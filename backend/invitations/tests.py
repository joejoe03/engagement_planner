from datetime import timedelta
from unittest import mock

from django.core.cache import cache
from django.utils import timezone

from events.models import EventMember
from guests.models import Guest, Household
from guests.tests import GuestApiTestCase

from .models import Invitation, RsvpResponse
from .public import InviteRateThrottle
from .tokens import hash_token


class InvitationTestCase(GuestApiTestCase):
    def setUp(self):
        super().setUp()
        cache.clear()  # the public pages are rate limited per address
        self.event.starts_at = timezone.now() + timedelta(days=30)
        self.event.save()
        self.client.force_authenticate(self.owner)
        # The owner is the default sender, the editor sends for the bride.
        EventMember.objects.filter(user=self.owner, event=self.event).update(is_default_sender=True)
        EventMember.objects.filter(user=self.editor, event=self.event).update(sends_for="BRIDE")

    def invite(self, guest, sender=None):
        return Invitation.objects.create(event=self.event, guest=guest, sender_user=sender or self.owner)

    def public(self, invitation, path=""):
        self.client.force_authenticate(None)
        return self.client.get(f"/api/v1/invite/{invitation.token}/{path}")

    def answer(self, invitation, status, **extra):
        self.client.force_authenticate(None)
        return self.client.post(f"/api/v1/invite/{invitation.token}/rsvp/", {"status": status, **extra}, format="json")


class AdminInvitationTests(InvitationTestCase):
    def test_generate_creates_links_for_adults_only_with_the_right_sender(self):
        bride = self.make_guest("Bride friend", "+447700900001", age=30, affiliation="BRIDE")
        groom = self.make_guest("Groom friend", "+447700900002", age=30, affiliation="GROOM")
        self.make_guest("Child", "", age=9)
        response = self.client.post(f"{self.base}/invitations/generate/")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["created"], 2)
        self.assertEqual(Invitation.objects.get(guest=bride).sender_user, self.editor)
        self.assertEqual(Invitation.objects.get(guest=groom).sender_user, self.owner)  # nobody sends for groom: default
        # Running it again creates nothing new.
        self.assertEqual(self.client.post(f"{self.base}/invitations/generate/").json()["created"], 0)

    def test_generate_reports_guests_without_a_sender(self):
        EventMember.objects.filter(event=self.event).update(is_default_sender=False)
        self.make_guest("Sarah", "+447700900001", age=30)
        response = self.client.post(f"{self.base}/invitations/generate/").json()
        self.assertEqual(response["created"], 0)
        self.assertEqual(response["skipped"][0]["reason"], "no_sender")

    def test_list_and_summary(self):
        a = self.invite(self.make_guest("Anna", "+447700900001", age=30))
        self.invite(self.make_guest("Ben", "+447700900002", age=30))
        a.status, a.sent_at = "SENT", timezone.now()
        a.save()
        self.make_guest("No link", "+447700900003", age=30)
        listing = self.client.get(f"{self.base}/invitations/").json()
        self.assertEqual([r["guest_name"] for r in listing["results"]], ["Anna", "Ben"])
        self.assertEqual(len(listing["results"][0]["token_hint"]), 4)
        self.assertNotIn(a.token, str(listing))
        summary = self.client.get(f"{self.base}/invitations/summary/").json()
        self.assertEqual(summary, {"total": 2, "active": 2, "sent": 1, "viewed": 0, "revoked": 0, "missing": 1})
        self.assertEqual(self.client.get(f"{self.base}/invitations/?status=SENT").json()["count"], 1)
        self.assertEqual(self.client.get(f"{self.base}/invitations/?status=NOPE").status_code, 400)

    def test_link_regenerate_and_revoke(self):
        invitation = self.invite(self.make_guest("Anna", "+447700900001", age=30))
        old_token = invitation.token
        link = self.client.get(f"{self.base}/invitations/{invitation.id}/link/")
        self.assertEqual(link.json()["url"], f"http://localhost:5173/invite/{old_token}")
        self.assertEqual(link["Cache-Control"], "no-store")

        self.assertEqual(self.client.post(f"{self.base}/invitations/{invitation.id}/revoke/").json()["status"], "REVOKED")
        self.assertEqual(self.client.get(f"/api/v1/invite/{old_token}/").status_code, 404)
        self.assertEqual(self.client.get(f"{self.base}/invitations/{invitation.id}/link/").json()["code"], "invitation_revoked")

        self.assertEqual(self.client.post(f"{self.base}/invitations/{invitation.id}/regenerate/").json()["status"], "CREATED")
        invitation.refresh_from_db()
        self.assertNotEqual(invitation.token, old_token)
        self.assertEqual(invitation.token_hash, hash_token(invitation.token))
        self.assertEqual(self.client.get(f"/api/v1/invite/{old_token}/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/v1/invite/{invitation.token}/").status_code, 200)

    def test_roles(self):
        invitation = self.invite(self.make_guest("Anna", "+447700900001", age=30))
        self.client.force_authenticate(self.viewer)
        self.assertEqual(self.client.get(f"{self.base}/invitations/").status_code, 200)
        for path in ("generate/", f"{invitation.id}/regenerate/", f"{invitation.id}/revoke/"):
            self.assertEqual(self.client.post(f"{self.base}/invitations/{path}").status_code, 403, path)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(f"{self.base}/invitations/").json()["code"], "event_not_found")

    def test_other_events_invitations_are_not_found(self):
        other_guest = self.make_guest("Zed", "+447700900009", age=30, event=self.other_event)
        other = Invitation.objects.create(event=self.other_event, guest=other_guest, sender_user=self.outsider)
        self.assertEqual(self.client.post(f"{self.base}/invitations/{other.id}/revoke/").status_code, 404)


class PublicInvitationTests(InvitationTestCase):
    def setUp(self):
        super().setUp()
        self.household = Household.objects.create(event=self.event, name="Haddad family")
        self.sarah = self.make_guest("Sarah", "+447700900001", age=34, household=self.household)
        self.omar = self.make_guest("Omar", "+447700900002", age=36, household=self.household)
        self.daniel = self.make_guest("Daniel", "", age=9, household=self.household)
        self.household.representative = self.sarah
        self.household.save()
        self.sarah_link = self.invite(self.sarah)
        self.omar_link = self.invite(self.omar)

    def test_opening_the_link_shows_the_invitation_and_marks_it_viewed_without_answering(self):
        response = self.public(self.sarah_link)
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["guest"]["name"], "Sarah")
        self.assertEqual(body["rsvp_status"], "PENDING")
        self.assertEqual(body["event"]["name"], "Wedding")
        self.assertFalse(body["locked"])
        self.assertEqual(response["Cache-Control"], "no-store")
        self.assertEqual(response["Referrer-Policy"], "no-referrer")
        self.sarah_link.refresh_from_db()
        self.assertEqual(self.sarah_link.status, "VIEWED")
        self.assertIsNotNone(self.sarah_link.viewed_at)
        self.sarah.refresh_from_db()
        self.assertEqual(self.sarah.rsvp_status, "PENDING")

    def test_nothing_private_is_exposed(self):
        text = self.public(self.sarah_link).content.decode()
        for secret in ("+4477", "token", "sender", self.sarah_link.token_hash):
            self.assertNotIn(secret, text)

    def test_only_the_representative_can_answer_for_children(self):
        members = {m["name"]: m for m in self.public(self.sarah_link).json()["household"]["members"]}
        self.assertTrue(members["Sarah"]["is_me"] and members["Sarah"]["can_answer"])
        self.assertTrue(members["Daniel"]["can_answer"])
        self.assertFalse(members["Omar"]["can_answer"])

        omar_view = {m["name"]: m for m in self.public(self.omar_link).json()["household"]["members"]}
        self.assertFalse(omar_view["Daniel"]["can_answer"])
        denied = self.answer(self.omar_link, "ATTENDING", guest_id=str(self.daniel.id))
        self.assertEqual((denied.status_code, denied.json()["code"]), (403, "not_allowed"))

        ok = self.answer(self.sarah_link, "ATTENDING", guest_id=str(self.daniel.id))
        self.assertEqual(ok.status_code, 200)
        self.daniel.refresh_from_db()
        self.assertEqual(self.daniel.rsvp_status, "ATTENDING")

    def test_cannot_answer_for_someone_in_another_household_or_event(self):
        stranger = self.make_guest("Stranger", "+447700900007", age=40)
        self.assertEqual(self.answer(self.sarah_link, "ATTENDING", guest_id=str(stranger.id)).status_code, 403)
        self.assertEqual(self.answer(self.sarah_link, "ATTENDING", guest_id=str(self.omar.id)).status_code, 403)

    def test_answering_changing_and_cancelling(self):
        self.assertEqual(self.answer(self.sarah_link, "CANCELLED").json()["code"], "invalid_transition")
        self.assertEqual(self.answer(self.sarah_link, "PENDING").status_code, 400)

        self.assertEqual(self.answer(self.sarah_link, "ATTENDING").json()["rsvp_status"], "ATTENDING")
        self.assertEqual(self.answer(self.sarah_link, "CANCELLED").json()["rsvp_status"], "CANCELLED")
        self.assertEqual(self.answer(self.sarah_link, "ATTENDING").json()["rsvp_status"], "ATTENDING")
        self.assertEqual(self.answer(self.sarah_link, "NOT_ATTENDING").json()["rsvp_status"], "NOT_ATTENDING")
        # Repeating the same answer is harmless and not logged twice.
        self.answer(self.sarah_link, "NOT_ATTENDING")
        history = list(RsvpResponse.objects.filter(guest=self.sarah).values_list("status", flat=True).order_by("changed_at"))
        self.assertEqual(history, ["ATTENDING", "CANCELLED", "ATTENDING", "NOT_ATTENDING"])
        self.assertIsNone(RsvpResponse.objects.filter(guest=self.sarah).first().changed_by_user)

    def test_responses_lock_once_the_event_starts(self):
        self.answer(self.sarah_link, "ATTENDING")
        self.event.starts_at = timezone.now() - timedelta(minutes=1)
        self.event.save()
        locked = self.answer(self.sarah_link, "CANCELLED")
        self.assertEqual((locked.status_code, locked.json()["code"]), (409, "event_started"))
        body = self.public(self.sarah_link).json()
        self.assertTrue(body["locked"])
        self.assertFalse(any(m["can_answer"] for m in body["household"]["members"]))
        self.sarah.refresh_from_db()
        self.assertEqual(self.sarah.rsvp_status, "ATTENDING")

    def test_guest_without_a_household(self):
        solo = self.make_guest("Solo", "+447700900008", age=50)
        link = self.invite(solo)
        self.assertIsNone(self.public(link).json()["household"])
        self.assertEqual(self.answer(link, "ATTENDING").json()["rsvp_status"], "ATTENDING")

    def test_bad_links_are_all_the_same_404(self):
        self.client.force_authenticate(None)
        for token in ("nope", "A" * 43, hash_token("x")):
            response = self.client.get(f"/api/v1/invite/{token}/")
            self.assertEqual((response.status_code, response.json()["code"]), (404, "invitation_not_found"), token)
        self.assertEqual(self.client.post("/api/v1/invite/nope/rsvp/", {"status": "ATTENDING"}, format="json").status_code, 404)
        expired = self.invite(self.make_guest("Late", "+447700900006", age=30))
        expired.expires_at = timezone.now() - timedelta(seconds=1)
        expired.save()
        self.assertEqual(self.public(expired).status_code, 404)

    def test_no_session_or_csrf_needed(self):
        from rest_framework.test import APIClient

        client = APIClient(enforce_csrf_checks=True)
        response = client.post(f"/api/v1/invite/{self.sarah_link.token}/rsvp/", {"status": "ATTENDING"}, format="json")
        self.assertEqual(response.status_code, 200)

    def test_public_pages_are_rate_limited(self):
        with mock.patch.object(InviteRateThrottle, "THROTTLE_RATES", {"invite": "3/min"}):
            codes = [self.public(self.sarah_link).status_code for _ in range(5)]
        self.assertEqual(codes, [200, 200, 200, 429, 429])
