from datetime import timedelta

from django.utils import timezone

from audit.services import record
from invitations.models import Invitation
from messaging.models import WhatsAppMessage, WhatsAppSession
from seating.models import SeatAssignment, SeatingPlan, SeatingTable
from invitations.tests import InvitationTestCase


class DashboardTests(InvitationTestCase):
    def setUp(self):
        super().setUp()
        self.url = f"{self.base}/dashboard/"

    def test_an_empty_event(self):
        body = self.client.get(self.url).json()
        self.assertEqual(body["guests"], {"total": 0, "children": 0, "attending": 0, "pending": 0, "not_attending": 0, "cancelled": 0})
        self.assertEqual(body["attention"], [])
        self.assertEqual(body["activity"], [])
        self.assertIsNone(body["seating"]["plan"])
        self.assertEqual([s["key"] for s in body["sides"]], ["BRIDE", "GROOM", "OTHER"])
        self.assertEqual(body["days_until"], 30)

    def test_numbers(self):
        self.make_guest("A", "+447700900001", age=30, affiliation="BRIDE", rsvp_status="ATTENDING")
        self.make_guest("B", "+447700900002", age=30, affiliation="BRIDE")
        self.make_guest("C", "+447700900003", age=30, affiliation="GROOM", rsvp_status="ATTENDING")
        self.make_guest("D", "+447700900004", age=30, affiliation="BOTH", rsvp_status="NOT_ATTENDING")
        self.make_guest("E", "+447700900005", age=30, affiliation="NEUTRAL", rsvp_status="CANCELLED")
        self.make_guest("Kid", "", age=8, affiliation="BRIDE", rsvp_status="ATTENDING")
        body = self.client.get(self.url).json()
        self.assertEqual(body["guests"], {"total": 6, "children": 1, "attending": 3, "pending": 1, "not_attending": 1, "cancelled": 1})
        sides = {s["key"]: (s["attending"], s["total"]) for s in body["sides"]}
        self.assertEqual(sides, {"BRIDE": (2, 3), "GROOM": (1, 1), "OTHER": (0, 2)})

    def test_invitations_and_attention_items(self):
        sent = self.invite(self.make_guest("Sent", "+447700900001", age=30))
        sent.sent_at, sent.viewed_at = timezone.now(), timezone.now()
        sent.save()
        failed = self.invite(self.make_guest("Failed", "+447700900002", age=30))
        self.make_guest("NoLink", "+447700900003", age=30)
        self.make_guest("Kid", "", age=5)  # children never need a link
        session = WhatsAppSession.objects.create(user=self.owner, phone_number="+447700900100", status="CONNECTED")
        WhatsAppMessage.objects.create(event=self.event, invitation=failed, session=session, sender_user=self.owner, status="FAILED")
        body = self.client.get(self.url).json()
        self.assertEqual(body["invitations"], {"sent": 1, "viewed": 1, "unsent_adults": 2})
        self.assertEqual(body["attention"], [{"key": "failed_messages", "count": 1}, {"key": "unsent_invitations", "count": 2}])

    def test_a_failed_message_that_was_resent_is_no_longer_a_problem(self):
        invitation = self.invite(self.make_guest("Failed", "+447700900002", age=30))
        session = WhatsAppSession.objects.create(user=self.owner, phone_number="+447700900100", status="CONNECTED")
        first = WhatsAppMessage.objects.create(event=self.event, invitation=invitation, session=session, sender_user=self.owner, status="FAILED")
        WhatsAppMessage.objects.create(event=self.event, invitation=invitation, session=session, sender_user=self.owner, status="QUEUED", resend_of=first)
        keys = [a["key"] for a in self.client.get(self.url).json()["attention"]]
        self.assertNotIn("failed_messages", keys)

    def test_seating_summary_uses_the_approved_plan_else_the_newest(self):
        a = self.make_guest("A", "+447700900001", age=30, rsvp_status="ATTENDING")
        b = self.make_guest("B", "+447700900002", age=30, rsvp_status="ATTENDING")
        self.make_guest("C", "+447700900003", age=30, rsvp_status="ATTENDING")
        table = SeatingTable.objects.create(event=self.event, name="T1", capacity=1)
        old = SeatingPlan.objects.create(event=self.event, name="Old", created_at=timezone.now() - timedelta(days=2))
        new = SeatingPlan.objects.create(event=self.event, name="New")
        SeatAssignment.objects.create(seating_plan=new, seating_table=table, guest=a)
        SeatAssignment.objects.create(seating_plan=new, seating_table=table, guest=b)  # over capacity
        seating = self.client.get(self.url).json()["seating"]
        self.assertEqual((seating["plan"]["name"], seating["confirmed"], seating["seated"], seating["unseated"], seating["over_capacity"]), ("New", 3, 2, 1, 1))
        keys = [(a["key"], a["count"]) for a in self.client.get(self.url).json()["attention"]]
        self.assertIn(("over_capacity", 1), keys)
        self.assertIn(("unseated_confirmed", 1), keys)
        SeatingPlan.objects.filter(pk=old.pk).update(status="APPROVED")
        self.assertEqual(self.client.get(self.url).json()["seating"]["plan"]["name"], "Old")

    def test_recent_activity_is_the_newest_five(self):
        for i in range(7):
            record(self.event, "guest.created", actor=self.owner, target_label=f"G{i}", detail="Guest added")
        activity = self.client.get(self.url).json()["activity"]
        self.assertEqual([e["target_label"] for e in activity], ["G6", "G5", "G4", "G3", "G2"])

    def test_days_until_follows_the_events_own_timezone(self):
        self.event.timezone = "Pacific/Auckland"
        self.event.starts_at = timezone.now() + timedelta(days=3)
        self.event.save()
        days = self.client.get(self.url).json()["days_until"]
        self.assertIn(days, (3, 4))
        self.event.starts_at = timezone.now() - timedelta(days=2)
        self.event.save()
        self.assertLess(self.client.get(self.url).json()["days_until"], 0)

    def test_access(self):
        self.client.force_authenticate(self.viewer)
        self.assertEqual(self.client.get(self.url).status_code, 200)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(self.url).json()["code"], "event_not_found")
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 403)
