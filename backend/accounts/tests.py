from datetime import timedelta

from django.core.cache import cache
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework.throttling import ScopedRateThrottle

from audit.models import AuditLog
from events.models import Event, EventMember

from .models import FailedLogin, User

LOGIN = "/api/v1/auth/login/"


class LoginLockoutTests(TestCase):
    def setUp(self):
        cache.clear()  # the per-address throttle counts live in the cache
        self.user = User.objects.create_user("omar", password="right-password", full_name="Omar")
        self.event = Event.objects.create(
            name="Wedding", starts_at=timezone.now() + timedelta(days=30), timezone="UTC", created_by=self.user
        )
        EventMember.objects.create(event=self.event, user=self.user, role="OWNER")
        self.client = APIClient()

    def attempt(self, username="omar", password="wrong"):
        return self.client.post(LOGIN, {"username": username, "password": password}, format="json")

    def test_wrong_password_is_a_plain_401_until_the_limit(self):
        for _ in range(4):
            response = self.attempt()
            self.assertEqual(response.status_code, 401)
            self.assertEqual(response.data["code"], "invalid_credentials")

    def test_fifth_wrong_password_locks_the_account(self):
        for _ in range(4):
            self.attempt()
        response = self.attempt()
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.data["code"], "account_locked")
        self.assertIn("15 minutes", response.data["detail"])
        self.assertLessEqual(int(response["Retry-After"]), 15 * 60)

    def test_correct_password_is_refused_while_locked(self):
        for _ in range(5):
            self.attempt()
        response = self.attempt(password="right-password")
        self.assertEqual(response.status_code, 429)
        self.assertEqual(self.client.get("/api/v1/auth/me/").status_code, 403)  # no session was started

    def test_attempts_while_locked_do_not_extend_the_lock(self):
        for _ in range(5):
            self.attempt()
        before = FailedLogin.objects.count()
        for _ in range(3):
            self.attempt()
        self.assertEqual(FailedLogin.objects.count(), before)

    def test_lock_ends_after_the_window(self):
        for _ in range(5):
            self.attempt()
        FailedLogin.objects.update(created_at=timezone.now() - timedelta(minutes=16))
        self.assertEqual(self.attempt(password="right-password").status_code, 200)

    def test_old_failures_do_not_count(self):
        for _ in range(4):
            self.attempt()
        FailedLogin.objects.update(created_at=timezone.now() - timedelta(minutes=16))
        self.assertEqual(self.attempt().status_code, 401)

    def test_success_clears_the_count(self):
        for _ in range(4):
            self.attempt()
        self.assertEqual(self.attempt(password="right-password").status_code, 200)
        self.assertFalse(FailedLogin.objects.exists())
        for _ in range(4):  # a fresh run of four is still not a lock
            self.assertEqual(self.attempt().status_code, 401)

    def test_other_accounts_are_not_affected(self):
        User.objects.create_user("sara", password="sara-password", full_name="Sara")
        for _ in range(5):
            self.attempt()
        self.assertEqual(self.attempt("sara", "sara-password").status_code, 200)

    def test_username_case_does_not_dodge_the_lock(self):
        for name in ["omar", "OMAR", "Omar", "oMar", "omar"]:
            self.attempt(name)
        self.assertEqual(self.attempt("omar", "right-password").status_code, 429)

    def test_unknown_usernames_behave_the_same(self):
        for _ in range(4):
            self.assertEqual(self.attempt("nobody").status_code, 401)
        response = self.attempt("nobody")
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.data["code"], "account_locked")

    def test_the_lock_and_sign_in_are_in_the_audit_log(self):
        for _ in range(5):
            self.attempt()
        locked = AuditLog.objects.get(action="security.account_locked")
        self.assertEqual(locked.event, self.event)
        self.assertEqual(locked.actor_kind, AuditLog.ActorKind.SYSTEM)
        self.assertEqual(locked.type, "security")
        self.assertNotIn("wrong-password", locked.detail)

        FailedLogin.objects.all().delete()
        self.attempt(password="right-password")
        signed_in = AuditLog.objects.get(action="security.signed_in")
        self.assertEqual(signed_in.actor_user, self.user)

    def test_unknown_username_writes_no_audit_entry(self):
        for _ in range(5):
            self.attempt("nobody")
        self.assertFalse(AuditLog.objects.exists())

    @patch.dict(ScopedRateThrottle.THROTTLE_RATES, {"login": "3/min"})
    def test_one_address_is_rate_limited_across_usernames(self):
        # Different usernames never reach the per-account lock, so the address limit stops guessing.
        codes = [self.attempt(f"user{i}").status_code for i in range(5)]
        self.assertEqual(codes[:3], [401, 401, 401])
        self.assertEqual(codes[3], 429)
