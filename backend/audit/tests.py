from datetime import timedelta
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile

from django.utils import timezone

from events.models import EventMember
from guests.models import Household
from invitations.models import Invitation
from invitations.tests import InvitationTestCase
from messaging import sender, wasender
from messaging.tests import API_KEY, MessagingTestCase

from .models import AuditLog
from .services import record


def entries(event, action=None):
    queryset = AuditLog.objects.filter(event=event)
    return queryset.filter(action=action) if action else queryset


class AuditApiTests(InvitationTestCase):
    def setUp(self):
        super().setUp()
        self.url = f"{self.base}/audit/"
        record(self.event, "guest.created", actor=self.editor, target_label="Sarah", detail="x")
        record(self.event, "rsvp.changed", kind=AuditLog.ActorKind.GUEST, target_label="Noor", detail="Status changed from PENDING to ATTENDING")
        record(self.event, "whatsapp.failed", target_label="Priya", detail="Message failed: number is not on WhatsApp")
        record(self.event, "household.created", actor=self.owner, target_label="Haddad family")
        record(self.other_event, "guest.created", actor=self.outsider, target_label="Not mine")

    def test_lists_newest_first_and_only_this_events_entries(self):
        body = self.client.get(self.url).json()
        self.assertEqual(body["count"], 4)
        self.assertEqual([e["target_label"] for e in body["results"]], ["Haddad family", "Priya", "Noor", "Sarah"])
        first = body["results"][0]
        self.assertEqual(set(first), {"id", "created_at", "type", "action", "actor_kind", "actor_name", "detail", "target_label"})
        self.assertEqual((first["type"], first["actor_name"]), ("guest", "Owner"))  # households count as "guest"
        kinds = {e["target_label"]: (e["actor_kind"], e["actor_name"]) for e in body["results"]}
        self.assertEqual(kinds["Noor"], ("GUEST", ""))
        self.assertEqual(kinds["Priya"], ("SYSTEM", ""))

    def test_filters(self):
        def labels(query):
            return sorted(e["target_label"] for e in self.client.get(f"{self.url}?{query}").json()["results"])

        self.assertEqual(labels("type=rsvp"), ["Noor"])
        self.assertEqual(labels("type=guest"), ["Haddad family", "Sarah"])
        self.assertEqual(labels("actor=guest"), ["Noor"])
        self.assertEqual(labels("actor=system"), ["Priya"])
        self.assertEqual(labels(f"actor={self.editor.id}"), ["Sarah"])
        self.assertEqual(labels("search=whatsapp"), ["Priya"])
        self.assertEqual(labels("search=NOOR"), ["Noor"])
        AuditLog.objects.filter(target_label="Sarah").update(created_at=timezone.now() - timedelta(days=10))
        self.assertEqual(len(labels("days=7")), 3)
        self.assertEqual(len(labels("days=30")), 4)
        for bad in ("type=nope", "actor=nope", "days=abc", "days=0"):
            self.assertEqual(self.client.get(f"{self.url}?{bad}").status_code, 400, bad)

    def test_read_only_for_everyone(self):
        entry = AuditLog.objects.first()
        for method in ("post", "patch", "put", "delete"):
            response = getattr(self.client, method)(f"{self.url}{entry.id}/" if method != "post" else self.url, {}, format="json")
            self.assertIn(response.status_code, (404, 405), method)
        with self.assertRaises(RuntimeError):
            entry.detail = "changed"
            entry.save()

    def test_access(self):
        self.client.force_authenticate(self.viewer)
        self.assertEqual(self.client.get(self.url).status_code, 200)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(self.url).json()["code"], "event_not_found")
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_csv_export_respects_filters_and_neutralises_formulas(self):
        record(self.event, "guest.created", actor=self.owner, target_label="=HYPERLINK(\"x\")", detail="+1 injected")
        response = self.client.get(f"{self.url}export/?type=guest")
        self.assertEqual(response["Content-Type"], "text/csv; charset=utf-8")
        text = response.content.decode()
        self.assertIn("when_utc,actor,type,action,what_changed,target", text)
        self.assertIn("'=HYPERLINK", text)
        self.assertIn("'+1 injected", text)
        self.assertNotIn("Noor", text)  # an rsvp entry: filtered out
        self.assertEqual(self.client.get(f"{self.base}/audit/export/").status_code, 200)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(f"{self.url}export/").status_code, 404)


class AuditHookTests(MessagingTestCase):
    """The places that write to the log, one by one."""

    def test_guest_household_and_import_entries_never_contain_phone_numbers(self):
        created = self.client.post(f"{self.base}/guests/", {"name": "Sarah", "phone": "+447700900555", "age": 30}, format="json").json()
        self.client.patch(f"{self.base}/guests/{created['id']}/", {"phone": "+447700900556", "age": 31}, format="json")
        self.client.patch(f"{self.base}/guests/{created['id']}/", {"age": 31}, format="json")  # nothing changed
        household = self.client.post(f"{self.base}/households/", {"name": "Haddad"}, format="json").json()
        self.client.delete(f"{self.base}/households/{household['id']}/")
        self.client.post(f"{self.base}/guests/import/", {"file": SimpleUploadedFile("g.csv", b"name,phone,age\nAna,+447700900777,40\n")}, format="multipart")
        self.client.delete(f"{self.base}/guests/{created['id']}/")

        actions = list(entries(self.event).filter(action__startswith=("guest.")).order_by("created_at").values_list("action", "target_label", "detail"))
        self.assertEqual(
            actions,
            [
                ("guest.created", "Sarah", "Guest added"),
                ("guest.updated", "Sarah", "Changed: phone number, age"),
                ("guest.imported", "CSV file", "Imported 1 guest"),
                ("guest.deleted", "Sarah", "Guest removed"),
            ],
        )
        self.assertEqual(
            list(entries(self.event).filter(action__startswith="household.").order_by("created_at").values_list("action", flat=True)),
            ["household.created", "household.deleted"],
        )
        self.assertNotIn("+4477", str(list(AuditLog.objects.values_list("detail", "target_label", "target"))))
        self.assertTrue(all(e.actor_user_id == self.owner.id for e in entries(self.event)))

    def test_dry_run_import_is_not_logged(self):
        file = SimpleUploadedFile("g.csv", b"name,phone,age\nAna,+447700900777,40\n")
        self.client.post(f"{self.base}/guests/import/?dry_run=true", {"file": file}, format="multipart")
        self.assertFalse(entries(self.event, "guest.imported").exists())

    def test_team_and_event_changes(self):
        member = self.client.post(f"{self.base}/members/", {"username": "viewer", "role": "VIEWER"}, format="json")
        # viewer is already a member: a 400, so nothing is logged for it
        self.assertEqual(member.status_code, 400)
        extra = self.make_user("newbie")
        added = self.client.post(f"{self.base}/members/", {"username": "newbie", "role": "VIEWER"}, format="json").json()
        self.client.patch(f"{self.base}/members/{added['id']}/", {"role": "EDITOR", "sends_for": "BRIDE"}, format="json")
        self.client.delete(f"{self.base}/members/{added['id']}/")
        self.client.patch(f"/api/v1/events/{self.event.id}/", {"venue": "Rose Garden"}, format="json")
        rows = list(entries(self.event).filter(action__startswith="team.").order_by("created_at").values_list("action", "target_label", "detail"))
        self.assertEqual(
            rows,
            [
                ("team.member_added", "Newbie", "Added as Viewer"),
                ("team.member_updated", "Newbie", "Changed: role, sends invitations for"),
                ("team.member_removed", "Newbie", ""),
                ("team.event_updated", "Wedding", "Changed: venue"),
            ],
        )
        self.assertIsNotNone(extra)

    def test_invitation_links(self):
        self.make_guest("Anna", "+447700900001", age=30)
        self.client.post(f"{self.base}/invitations/generate/")
        self.client.post(f"{self.base}/invitations/generate/")  # nothing new: not logged again
        invitation = Invitation.objects.get()
        self.client.post(f"{self.base}/invitations/{invitation.id}/regenerate/")
        self.client.post(f"{self.base}/invitations/{invitation.id}/revoke/")
        rows = list(entries(self.event).filter(action__startswith="invitation.").order_by("created_at").values_list("action", "target_label"))
        self.assertEqual(
            rows,
            [("invitation.created", "1 guest"), ("invitation.regenerated", "Anna"), ("invitation.revoked", "Anna")],
        )
        self.assertNotIn(invitation.token, str(list(AuditLog.objects.values_list("detail", "target_label", "target"))))

    def test_guest_answers_through_their_link_are_logged_as_the_guest(self):
        household = Household.objects.create(event=self.event, name="Haddad")
        sarah = self.make_guest("Sarah", "+447700900001", age=34, household=household)
        daniel = self.make_guest("Daniel", "", age=9, household=household)
        household.representative = sarah
        household.save()
        link = self.invite(sarah)
        self.answer(link, "ATTENDING")
        self.answer(link, "ATTENDING")  # no change: not logged
        self.answer(link, "ATTENDING", guest_id=str(daniel.id))
        rows = list(entries(self.event, "rsvp.changed").order_by("created_at").values_list("actor_kind", "actor_user", "target_label", "detail"))
        self.assertEqual(
            rows,
            [
                ("GUEST", None, "Sarah", "Status changed from PENDING to ATTENDING"),
                ("GUEST", None, "Daniel", "Status changed from PENDING to ATTENDING (answered by Sarah)"),
            ],
        )

    def test_whatsapp_queueing_and_failures(self):
        self.make_guest("Anna", "+447700900001", age=30)
        self.client.post(f"{self.base}/messages/send/")
        self.assertEqual(entries(self.event, "whatsapp.queued").get().detail, "Queued 1 invitation for WhatsApp")
        sender.release_lock()
        with mock.patch.object(wasender, "send_text", side_effect=wasender.WaSenderError("Number is not on WhatsApp")):
            sender.run_pass(min_gap=0)
        failed = entries(self.event, "whatsapp.failed").get()
        self.assertEqual((failed.actor_kind, failed.actor_user, failed.target_label), ("SYSTEM", None, "Anna"))
        self.assertEqual(failed.detail, "Message failed: Number is not on WhatsApp")
        self.assertNotIn(API_KEY, failed.detail)
        self.client.post(f"{self.base}/messages/retry-failed/")
        self.assertEqual(entries(self.event, "whatsapp.queued").count(), 2)
