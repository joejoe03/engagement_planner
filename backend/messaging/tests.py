from datetime import timedelta
from unittest import mock

from django.core.cache import cache
from django.core.management import call_command
from django.utils import timezone

from events.models import EventMember
from guests.models import Guest
from invitations.models import Invitation
from invitations.tests import InvitationTestCase

from . import crypto, sender, wasender
from .models import WhatsAppMessage, WhatsAppSession

API_KEY = "session-key-1234567890"


class MessagingTestCase(InvitationTestCase):
    def setUp(self):
        super().setUp()
        self.owner_session = self.connect(self.owner, "+447700900100")
        self.editor_session = self.connect(self.editor, "+447700900200")

    @staticmethod
    def connect(user, phone, status=WhatsAppSession.Status.CONNECTED):
        return WhatsAppSession.objects.create(
            user=user, phone_number=phone, status=status, api_key_encrypted=crypto.encrypt(API_KEY)
        )

    def queue_for(self, invitation, session=None):
        return WhatsAppMessage.objects.create(
            event=self.event,
            invitation=invitation,
            session=session or WhatsAppSession.objects.get(user=invitation.sender_user),
            sender_user=invitation.sender_user,
        )


class SessionTests(MessagingTestCase):
    url = "/api/v1/whatsapp/session/"

    def setUp(self):
        super().setUp()
        WhatsAppSession.objects.all().delete()
        self.client.force_authenticate(self.editor)

    def test_not_connected_by_default(self):
        body = self.client.get(self.url).json()
        self.assertEqual((body["status"], body["connected"]), ("DISCONNECTED", False))

    def test_connect_checks_the_key_and_never_returns_or_stores_it_in_plain_text(self):
        with mock.patch.object(wasender, "get_status", return_value="connected") as check:
            response = self.client.put(self.url, {"phone_number": "+44 7700 900 200", "api_key": API_KEY}, format="json")
        check.assert_called_once_with(API_KEY)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["connected"])
        self.assertEqual(response.json()["phone_number"], "+447700900200")
        self.assertNotIn(API_KEY, response.content.decode())
        self.assertNotIn(API_KEY, self.client.get(self.url).content.decode())
        stored = WhatsAppSession.objects.get(user=self.editor).api_key_encrypted
        self.assertNotIn(API_KEY, stored)
        self.assertEqual(crypto.decrypt(stored), API_KEY)

    def test_rejects_sessions_that_are_not_connected_or_bad_input(self):
        with mock.patch.object(wasender, "get_status", return_value="need_scan"):
            response = self.client.put(self.url, {"phone_number": "+447700900200", "api_key": API_KEY}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("need_scan", response.json()["fields"]["api_key"][0])
        self.assertFalse(WhatsAppSession.objects.exists())
        for body in ({"phone_number": "0770", "api_key": API_KEY}, {"phone_number": "+447700900200", "api_key": "x"}, {}):
            self.assertEqual(self.client.put(self.url, body, format="json").status_code, 400)

    def test_wasender_errors(self):
        with mock.patch.object(wasender, "get_status", side_effect=wasender.WaSenderError("WaSender did not accept this API key.")):
            response = self.client.put(self.url, {"phone_number": "+447700900200", "api_key": API_KEY}, format="json")
        self.assertEqual(response.json()["fields"]["api_key"], ["WaSender did not accept this API key."])
        with mock.patch.object(wasender, "get_status", side_effect=wasender.WaSenderUnreachable("x")):
            response = self.client.put(self.url, {"phone_number": "+447700900200", "api_key": API_KEY}, format="json")
        self.assertEqual((response.status_code, response.json()["code"]), (502, "whatsapp_unreachable"))

    def test_disconnect_erases_the_key(self):
        self.connect(self.editor, "+447700900200")
        self.assertEqual(self.client.delete(self.url).status_code, 204)
        session = WhatsAppSession.objects.get(user=self.editor)
        self.assertEqual((session.api_key_encrypted, session.status), ("", "DISCONNECTED"))

    def test_requires_login(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 403)


class QueueTests(MessagingTestCase):
    def test_send_unsent_makes_links_and_queues_each_from_the_right_number(self):
        bride = self.make_guest("Bride friend", "+447700900001", age=30, affiliation="BRIDE")
        other = self.make_guest("Other", "+447700900002", age=30)
        self.make_guest("Child", "", age=8)
        response = self.client.post(f"{self.base}/messages/send/")
        self.assertEqual((response.status_code, response.json()["queued"], response.json()["skipped"]), (201, 2, []))
        by_guest = {m.invitation.guest_id: m for m in WhatsAppMessage.objects.all()}
        self.assertEqual(by_guest[bride.id].session, self.editor_session)
        self.assertEqual(by_guest[other.id].session, self.owner_session)
        self.assertEqual({m.status for m in by_guest.values()}, {"QUEUED"})
        # Nothing new the second time.
        self.assertEqual(self.client.post(f"{self.base}/messages/send/").json()["queued"], 0)

    def test_senders_without_a_connected_number_are_skipped_and_reported(self):
        self.editor_session.delete()
        guest = self.make_guest("Bride friend", "+447700900001", age=30, affiliation="BRIDE")
        body = self.client.post(f"{self.base}/messages/send/").json()
        self.assertEqual(body["queued"], 0)
        self.assertEqual(body["skipped"], [{"guest_id": str(guest.id), "guest_name": "Bride friend", "reason": "sender_not_connected"}])
        summary = self.client.get(f"{self.base}/messages/summary/").json()
        connected = {s["name"]: s["connected"] for s in summary["senders"]}
        self.assertEqual(connected, {"Owner": True, "Editor": False})

    def test_resend_one_and_double_queue_protection(self):
        invitation = self.invite(self.make_guest("Anna", "+447700900001", age=30))
        first = self.client.post(f"{self.base}/messages/", {"invitation_id": str(invitation.id)}, format="json")
        self.assertEqual(first.status_code, 201)
        again = self.client.post(f"{self.base}/messages/", {"invitation_id": str(invitation.id)}, format="json")
        self.assertEqual((again.status_code, again.json()["code"]), (409, "already_queued"))
        WhatsAppMessage.objects.update(status="FAILED")
        third = self.client.post(f"{self.base}/messages/", {"invitation_id": str(invitation.id)}, format="json").json()
        self.assertEqual(third["resend_of_id"], first.json()["id"])

    def test_cannot_queue_a_revoked_link_or_another_events_invitation(self):
        invitation = self.invite(self.make_guest("Anna", "+447700900001", age=30))
        invitation.status = "REVOKED"
        invitation.save()
        response = self.client.post(f"{self.base}/messages/", {"invitation_id": str(invitation.id)}, format="json")
        self.assertEqual(response.json()["code"], "invitation_revoked")
        other_guest = self.make_guest("Zed", "+447700900009", age=30, event=self.other_event)
        other = Invitation.objects.create(event=self.other_event, guest=other_guest, sender_user=self.outsider)
        self.assertEqual(self.client.post(f"{self.base}/messages/", {"invitation_id": str(other.id)}, format="json").status_code, 404)

    def test_retry_failed_and_summary_count_only_the_latest_attempt(self):
        a = self.invite(self.make_guest("Anna", "+447700900001", age=30))
        b = self.invite(self.make_guest("Ben", "+447700900002", age=30))
        self.queue_for(a)
        self.queue_for(b)
        WhatsAppMessage.objects.update(status="FAILED", last_error="Number is not on WhatsApp")
        before = self.client.get(f"{self.base}/messages/summary/").json()
        self.assertEqual((before["failed"], before["queued"], before["total"]), (2, 0, 2))

        response = self.client.post(f"{self.base}/messages/retry-failed/")
        self.assertEqual(response.json()["queued"], 2)
        after = self.client.get(f"{self.base}/messages/summary/").json()
        self.assertEqual((after["failed"], after["queued"], after["total"]), (0, 2, 2))
        self.assertEqual(self.client.get(f"{self.base}/messages/").json()["count"], 4)  # the log keeps history

    def test_log_filters_and_never_shows_a_full_number(self):
        invitation = self.invite(self.make_guest("Anna", "+447700900123", age=30))
        self.queue_for(invitation)
        body = self.client.get(f"{self.base}/messages/?status=QUEUED&search=ann").json()
        self.assertEqual(body["count"], 1)
        row = body["results"][0]
        self.assertEqual((row["guest_name"], row["phone_last4"], row["sender_name"]), ("Anna", "0123", "Owner"))
        self.assertNotIn("+447700900123", str(body))
        self.assertEqual(self.client.get(f"{self.base}/messages/?status=NOPE").status_code, 400)

    def test_roles(self):
        invitation = self.invite(self.make_guest("Anna", "+447700900001", age=30))
        self.client.force_authenticate(self.viewer)
        self.assertEqual(self.client.get(f"{self.base}/messages/").status_code, 200)
        self.assertEqual(self.client.get(f"{self.base}/messages/summary/").status_code, 200)
        self.assertEqual(self.client.post(f"{self.base}/messages/send/").status_code, 403)
        self.assertEqual(self.client.post(f"{self.base}/messages/retry-failed/").status_code, 403)
        self.assertEqual(self.client.post(f"{self.base}/messages/", {"invitation_id": str(invitation.id)}, format="json").status_code, 403)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(f"{self.base}/messages/").json()["code"], "event_not_found")


class SenderTests(MessagingTestCase):
    def setUp(self):
        super().setUp()
        self.anna = self.invite(self.make_guest("Anna", "+447700900001", age=30))
        # The sender lock belongs to the database connection, which all tests share: start each one free.
        sender.release_lock()
        self.addCleanup(sender.release_lock)

    def run_pass(self, **kwargs):
        return sender.run_pass(per_minute=kwargs.pop("per_minute", 10), min_gap=kwargs.pop("min_gap", 0), **kwargs)

    def test_a_message_is_sent_with_the_link_and_the_invitation_is_marked_sent(self):
        message = self.queue_for(self.anna)
        with mock.patch.object(wasender, "send_text", return_value="555") as send:
            self.assertEqual(self.run_pass(), 1)
        key, to, text = send.call_args.args
        self.assertEqual((key, to), (API_KEY, "+447700900001"))
        self.assertIn(f"/invite/{self.anna.token}", text)
        self.assertIn("Wedding", text)
        message.refresh_from_db()
        self.assertEqual((message.status, message.attempts, message.wasender_message_id), ("SENT", 1, "555"))
        self.assertIsNotNone(message.sent_at)
        self.anna.refresh_from_db()
        self.assertEqual(self.anna.status, "SENT")
        self.assertIsNotNone(self.anna.sent_at)

    def test_a_viewed_invitation_is_not_moved_back_to_sent(self):
        self.anna.status = "VIEWED"
        self.anna.save()
        self.queue_for(self.anna)
        with mock.patch.object(wasender, "send_text", return_value="1"):
            self.run_pass()
        self.anna.refresh_from_db()
        self.assertEqual(self.anna.status, "VIEWED")

    def test_failures_are_recorded_and_not_retried_automatically(self):
        message = self.queue_for(self.anna)
        with mock.patch.object(wasender, "send_text", side_effect=wasender.WaSenderError("Number is not on WhatsApp")) as send:
            self.run_pass()
            self.run_pass()
        self.assertEqual(send.call_count, 1)
        message.refresh_from_db()
        self.assertEqual((message.status, message.last_error), ("FAILED", "Number is not on WhatsApp"))
        self.anna.refresh_from_db()
        self.assertEqual(self.anna.status, "CREATED")

    def test_unexpected_errors_do_not_stop_the_loop_or_leak_details(self):
        message = self.queue_for(self.anna)
        with mock.patch.object(wasender, "send_text", side_effect=RuntimeError(f"boom {API_KEY}")):
            with self.assertLogs("messaging.sender", "ERROR"):
                self.run_pass()
        message.refresh_from_db()
        self.assertEqual(message.status, "FAILED")
        self.assertNotIn(API_KEY, message.last_error)

    def test_at_most_ten_a_minute_per_number_and_other_numbers_are_not_held_back(self):
        guests = [self.invite(self.make_guest(f"G{i:02}", f"+4479009{i:05}", age=30)) for i in range(12)]
        for invitation in guests:
            self.queue_for(invitation)
        bride = self.invite(self.make_guest("Bride", "+447700999999", age=30), sender=self.editor)
        self.queue_for(bride)
        with mock.patch.object(wasender, "send_text", return_value="1"):
            for _ in range(14):
                self.run_pass()
        owner_sent = WhatsAppMessage.objects.filter(session=self.owner_session, status="SENT").count()
        self.assertEqual(owner_sent, 10)
        self.assertEqual(WhatsAppMessage.objects.filter(session=self.owner_session, status="QUEUED").count(), 2)
        self.assertEqual(WhatsAppMessage.objects.get(invitation=bride).status, "SENT")
        # A minute later the rest go out.
        WhatsAppMessage.objects.update(attempted_at=timezone.now() - timedelta(seconds=61))
        with mock.patch.object(wasender, "send_text", return_value="1"):
            self.run_pass()
            self.run_pass()
        self.assertFalse(WhatsAppMessage.objects.filter(status="QUEUED").exists())

    def test_messages_from_one_number_are_spaced_out(self):
        for i in range(3):
            self.queue_for(self.invite(self.make_guest(f"G{i}", f"+4477009000{i}0", age=30)))
        self.queue_for(self.anna)
        with mock.patch.object(wasender, "send_text", return_value="1"):
            self.assertEqual(sender.run_pass(per_minute=10, min_gap=6), 1)
            self.assertEqual(sender.run_pass(per_minute=10, min_gap=6), 0)
        WhatsAppMessage.objects.update(attempted_at=timezone.now() - timedelta(seconds=7))
        with mock.patch.object(wasender, "send_text", return_value="1"):
            self.assertEqual(sender.run_pass(per_minute=10, min_gap=6), 1)

    def test_messages_go_out_in_the_order_they_were_queued(self):
        first = self.queue_for(self.anna)
        second = self.queue_for(self.invite(self.make_guest("Ben", "+447700900002", age=30)))
        with mock.patch.object(wasender, "send_text", return_value="1"):
            self.run_pass()
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual((first.status, second.status), ("SENT", "QUEUED"))

    def test_slow_down_answers_wait_without_losing_the_message(self):
        message = self.queue_for(self.anna)
        cooldowns = {}
        with mock.patch.object(wasender, "send_text", side_effect=wasender.WaSenderRateLimited("slow", 60)) as send:
            self.run_pass(cooldowns=cooldowns)
            self.run_pass(cooldowns=cooldowns)
        self.assertEqual(send.call_count, 1)  # the second pass left the number alone
        message.refresh_from_db()
        self.assertEqual((message.status, message.attempts), ("QUEUED", 0))

    def test_revoked_or_disconnected_senders_fail_without_calling_whatsapp(self):
        revoked = self.queue_for(self.anna)
        self.anna.status = "REVOKED"
        self.anna.save()
        ben = self.invite(self.make_guest("Ben", "+447700900002", age=30), sender=self.editor)
        disconnected = self.queue_for(ben)
        self.editor_session.status = "DISCONNECTED"
        self.editor_session.save()
        with mock.patch.object(wasender, "send_text") as send:
            self.run_pass()
            self.run_pass()
        send.assert_not_called()
        revoked.refresh_from_db()
        disconnected.refresh_from_db()
        self.assertIn("revoked", revoked.last_error)
        self.assertIn("not connected", disconnected.last_error)

    def test_only_one_sender_can_run_at_a_time(self):
        import threading

        self.assertTrue(sender.try_lock())
        results = []

        def other_process():
            from django.db import connection

            results.append(sender.try_lock())  # a different database connection, like another process
            connection.close()

        thread = threading.Thread(target=other_process)
        thread.start()
        thread.join()
        self.assertEqual(results, [False])

    def test_the_command_does_nothing_while_another_sender_holds_the_lock(self):
        import threading
        from io import StringIO

        message = self.queue_for(self.anna)
        holding, release = threading.Event(), threading.Event()

        def holder():
            from django.db import connection

            sender.try_lock()
            holding.set()
            release.wait(10)
            connection.close()

        thread = threading.Thread(target=holder)
        thread.start()
        holding.wait(10)
        out = StringIO()
        with mock.patch.object(wasender, "send_text") as send:
            call_command("send_messages", "--once", "--min-gap", "0", stdout=out)
        release.set()
        thread.join()
        send.assert_not_called()
        self.assertIn("Another sender is already running", out.getvalue())
        message.refresh_from_db()
        self.assertEqual(message.status, "QUEUED")

    def test_management_command_runs_one_pass(self):
        message = self.queue_for(self.anna)
        with mock.patch.object(wasender, "send_text", return_value="9"):
            call_command("send_messages", "--once", "--min-gap", "0")
        message.refresh_from_db()
        self.assertEqual(message.status, "SENT")


class WaSenderClientTests(MessagingTestCase):
    @staticmethod
    def reply(status=200, body=None):
        response = mock.Mock(status_code=status, ok=status < 400)
        response.json.return_value = body if body is not None else {}
        return response

    def test_send_text_request_shape(self):
        with mock.patch("messaging.wasender.requests.request", return_value=self.reply(body={"success": True, "data": {"msgId": 42}})) as call:
            self.assertEqual(wasender.send_text(API_KEY, "+447700900001", "hi"), "42")
        args, kwargs = call.call_args
        self.assertEqual(args, ("POST", "https://www.wasenderapi.com/api/send-message"))
        self.assertEqual(kwargs["json"], {"to": "+447700900001", "text": "hi"})
        self.assertEqual(kwargs["headers"]["Authorization"], f"Bearer {API_KEY}")
        self.assertFalse(kwargs["allow_redirects"])
        self.assertIsNotNone(kwargs["timeout"])

    def test_errors_become_safe_messages(self):
        cases = [
            (self.reply(422, {"success": False, "message": "Validation failed"}), wasender.WaSenderError, "Validation failed"),
            (self.reply(500, None), wasender.WaSenderError, r"error \(500\)"),
            (self.reply(200, {"success": False, "message": "Session is not connected"}), wasender.WaSenderError, "Session is not connected"),
        ]
        for response, error, text in cases:
            with mock.patch("messaging.wasender.requests.request", return_value=response):
                with self.assertRaisesRegex(error, text):
                    wasender.send_text(API_KEY, "+447700900001", "hi")

    def test_rate_limit_and_network_errors(self):
        with mock.patch("messaging.wasender.requests.request", return_value=self.reply(429, {"retry_after": 30})):
            with self.assertRaises(wasender.WaSenderRateLimited) as caught:
                wasender.send_text(API_KEY, "+447700900001", "hi")
        self.assertEqual(caught.exception.retry_after, 30)
        import requests

        with mock.patch("messaging.wasender.requests.request", side_effect=requests.ConnectionError(f"{API_KEY} down")):
            with self.assertRaises(wasender.WaSenderUnreachable) as caught:
                wasender.send_text(API_KEY, "+447700900001", "hi")
        self.assertNotIn(API_KEY, str(caught.exception))

    def test_status(self):
        with mock.patch("messaging.wasender.requests.request", return_value=self.reply(body={"status": "connected"})):
            self.assertEqual(wasender.get_status(API_KEY), "connected")
        with mock.patch("messaging.wasender.requests.request", return_value=self.reply(401, {})):
            with self.assertRaisesRegex(wasender.WaSenderError, "did not accept"):
                wasender.get_status(API_KEY)
