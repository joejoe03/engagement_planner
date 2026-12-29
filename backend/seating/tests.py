from importlib import import_module

from django.apps import apps
from django.utils import timezone

from audit.models import AuditLog
from guests.models import Guest, Household
from guests.tests import GuestApiTestCase
from invitations.models import Invitation
from invitations.tests import InvitationTestCase

from .layout import MAX_X, MAX_Z, SPOTS
from .models import SeatAssignment, SeatingPlan, SeatingTable


class SeatingTestCase(GuestApiTestCase):
    def setUp(self):
        super().setUp()
        self.client.force_authenticate(self.owner)
        self.plans = f"{self.base}/seating/plans"
        self.tables_url = f"{self.base}/seating/tables"

    def attending(self, name, phone=None, **extra):
        phone = phone or f"+4477009{abs(hash(name)) % 100000:05}"
        return self.make_guest(name, phone, age=extra.pop("age", 30), rsvp_status="ATTENDING", **extra)

    def table(self, name="Table 1", capacity=4, label="", event=None):
        return SeatingTable.objects.create(event=event or self.event, name=name, capacity=capacity, label=label)

    def plan(self, name="Plan A", **extra):
        return SeatingPlan.objects.create(event=self.event, name=name, **extra)

    def seat(self, plan, guest, table, **extra):
        return self.client.post(
            f"{self.plans}/{plan.id}/seats/",
            {"guest_id": str(guest.id), "table_id": str(table.id) if table else None, **extra},
            format="json",
        )

    def seated(self, plan):
        return {a.guest.name: a.seating_table.name for a in SeatAssignment.objects.filter(seating_plan=plan).select_related("guest", "seating_table")}


class TableTests(SeatingTestCase):
    def test_create_list_in_natural_order_and_unique_names(self):
        for name in ("Table 10", "Table 2", "Table 1"):
            response = self.client.post(f"{self.tables_url}/", {"name": name, "capacity": 8, "label": "Friends"}, format="json")
            self.assertEqual(response.status_code, 201)
        self.assertEqual([t["name"] for t in self.client.get(f"{self.tables_url}/").json()["results"]], ["Table 1", "Table 2", "Table 10"])
        duplicate = self.client.post(f"{self.tables_url}/", {"name": "table 2", "capacity": 8}, format="json")
        self.assertEqual(duplicate.status_code, 400)
        self.assertEqual(self.client.post(f"{self.tables_url}/", {"name": "X", "capacity": 0}, format="json").status_code, 400)
        self.assertTrue(AuditLog.objects.filter(action="seating.table.created", target_label="Table 2").exists())

    def test_capacity_cannot_drop_below_whoever_is_already_seated(self):
        table, plan = self.table(capacity=4), self.plan()
        for name in ("A", "B", "C"):
            self.seat(plan, self.attending(name), table)
        url = f"{self.tables_url}/{table.id}/"
        self.assertEqual(self.client.patch(url, {"capacity": 2}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(url, {"capacity": 3}, format="json").status_code, 200)

    def test_delete_and_the_approved_plan_lock(self):
        table, plan = self.table(), self.plan()
        guest = self.attending("A")
        self.seat(plan, guest, table)
        self.client.post(f"{self.plans}/{plan.id}/approve/")
        blocked = self.client.delete(f"{self.tables_url}/{table.id}/")
        self.assertEqual((blocked.status_code, blocked.json()["code"]), (409, "plan_locked"))
        self.client.post(f"{self.plans}/{plan.id}/reopen/")
        self.assertEqual(self.client.delete(f"{self.tables_url}/{table.id}/").status_code, 204)
        self.assertFalse(SeatAssignment.objects.exists())

    def test_roles_and_other_events(self):
        table = self.table()
        foreign = self.table("Elsewhere", event=self.other_event)
        self.client.force_authenticate(self.viewer)
        self.assertEqual(self.client.get(f"{self.tables_url}/").status_code, 200)
        self.assertEqual(self.client.post(f"{self.tables_url}/", {"name": "N", "capacity": 2}, format="json").status_code, 403)
        self.client.force_authenticate(self.editor)
        self.assertEqual(self.client.patch(f"{self.tables_url}/{foreign.id}/", {"capacity": 3}, format="json").status_code, 404)
        self.assertEqual(self.client.delete(f"{self.tables_url}/{table.id}/").status_code, 204)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.get(f"{self.tables_url}/").json()["code"], "event_not_found")


class PlanTests(SeatingTestCase):
    def test_create_list_rename_delete(self):
        created = self.client.post(f"{self.plans}/", {"name": "Plan A"}, format="json")
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()["plan"]["status"], "DRAFT")
        plan_id = created.json()["plan"]["id"]
        listing = self.client.get(f"{self.plans}/").json()
        self.assertEqual([(p["name"], p["seated"]) for p in listing["results"]], [("Plan A", 0)])
        renamed = self.client.patch(f"{self.plans}/{plan_id}/", {"name": "Final"}, format="json")
        self.assertEqual(renamed.json()["plan"]["name"], "Final")
        self.assertEqual(self.client.delete(f"{self.plans}/{plan_id}/").status_code, 204)
        self.assertEqual(self.client.get(f"{self.plans}/{plan_id}/").status_code, 404)
        self.assertEqual(self.client.post(f"{self.plans}/", {"name": "  "}, format="json").status_code, 400)
        self.assertEqual(
            list(AuditLog.objects.filter(action__startswith="seating.plan_").order_by("created_at").values_list("action", flat=True)),
            ["seating.plan_created", "seating.plan_renamed", "seating.plan_deleted"],
        )

    def test_copy_keeps_only_guests_still_attending(self):
        table, source = self.table(capacity=5), self.plan("Original")
        coming, cancelled = self.attending("Coming"), self.attending("Cancelled")
        self.seat(source, coming, table)
        self.seat(source, cancelled, table)
        Guest.objects.filter(pk=cancelled.pk).update(rsvp_status="CANCELLED")
        copy = self.client.post(f"{self.plans}/", {"name": "Copy", "copy_from": str(source.id)}, format="json")
        self.assertEqual(copy.status_code, 201)
        copied = SeatingPlan.objects.get(name="Copy")
        self.assertEqual(self.seated(copied), {"Coming": "Table 1"})
        self.assertEqual(len(self.seated(source)), 2)  # the original is untouched

    def test_other_events_plans_are_not_found(self):
        foreign = SeatingPlan.objects.create(event=self.other_event, name="X")
        for method, suffix in (("get", ""), ("patch", ""), ("delete", ""), ("post", "approve/"), ("get", "export/")):
            response = getattr(self.client, method)(f"{self.plans}/{foreign.id}/{suffix}", {}, format="json")
            self.assertEqual(response.status_code, 404, (method, suffix))
        self.assertEqual(self.client.post(f"{self.plans}/", {"name": "N", "copy_from": str(foreign.id)}, format="json").status_code, 404)

    def test_viewers_read_but_cannot_change(self):
        plan = self.plan()
        self.client.force_authenticate(self.viewer)
        self.assertEqual(self.client.get(f"{self.plans}/{plan.id}/").status_code, 200)
        self.assertEqual(self.client.post(f"{self.plans}/", {"name": "N"}, format="json").status_code, 403)
        self.assertEqual(self.client.delete(f"{self.plans}/{plan.id}/").status_code, 403)


class SeatingTests(SeatingTestCase):
    def test_board_lists_only_confirmed_guests_as_unseated(self):
        plan, table = self.plan(), self.table(label="Bride's family")
        sarah = self.attending("Sarah")
        self.make_guest("Pending Pete", "+447700900111")
        self.make_guest("Gone Gail", "+447700900112", rsvp_status="CANCELLED")
        board = self.client.get(f"{self.plans}/{plan.id}/").json()
        self.assertEqual([g["name"] for g in board["unseated"]], ["Sarah"])
        self.assertEqual(board["stats"], {"confirmed": 1, "seated": 0, "unseated": 1, "over_capacity": 0})
        self.assertEqual((board["tables"][0]["label"], board["tables"][0]["capacity"]), ("Bride's family", 4))
        after = self.seat(plan, sarah, table).json()
        self.assertEqual(after["unseated"], [])
        self.assertEqual([g["name"] for g in after["tables"][0]["guests"]], ["Sarah"])
        self.assertEqual(after["stats"]["seated"], 1)

    def test_seat_move_and_unseat_with_audit_entries(self):
        plan, t1, t2 = self.plan(), self.table("Table 1"), self.table("Table 2")
        grace = self.attending("Grace")
        self.seat(plan, grace, t1)
        self.seat(plan, grace, t1)  # same table again: nothing happens
        self.seat(plan, grace, t2)
        self.assertEqual(self.seated(plan), {"Grace": "Table 2"})
        self.seat(plan, grace, None)
        self.assertEqual(self.seated(plan), {})
        self.assertEqual(self.seat(plan, grace, None).status_code, 200)  # already unseated is fine
        details = list(AuditLog.objects.filter(action__startswith="seating.", target_label="Grace").order_by("created_at").values_list("action", "detail"))
        self.assertEqual(
            details,
            [("seating.seated", "Seated at Table 1"), ("seating.moved", "Moved from Table 1 to Table 2"), ("seating.unseated", "Removed from Table 2")],
        )

    def test_only_confirmed_guests_can_be_seated(self):
        plan, table = self.plan(), self.table()
        pending = self.make_guest("Pending", "+447700900111")
        response = self.seat(plan, pending, table)
        self.assertEqual((response.status_code, response.json()["code"]), (409, "guest_not_confirmed"))

    def test_a_full_table_refuses_more_guests(self):
        plan, table = self.plan(), self.table(capacity=2)
        self.seat(plan, self.attending("A"), table)
        self.seat(plan, self.attending("B"), table)
        full = self.seat(plan, self.attending("C"), table)
        self.assertEqual((full.status_code, full.json()["code"]), (409, "table_full"))
        self.assertEqual(len(self.seated(plan)), 2)

    def test_household_comes_along_all_or_nothing(self):
        household = Household.objects.create(event=self.event, name="Haddad")
        sarah = self.attending("Sarah", household=household)
        daniel = self.attending("Daniel", age=9, phone="", household=household)
        self.make_guest("Mia", "", age=6, household=household)  # has not answered: stays out
        plan, big, small = self.plan(), self.table("Big", 5), self.table("Small", 1)

        refused = self.seat(plan, sarah, small, with_household=True)
        self.assertEqual(refused.json()["code"], "table_full")
        self.assertEqual(self.seated(plan), {})  # nobody was seated

        self.seat(plan, sarah, big, with_household=True)
        self.assertEqual(self.seated(plan), {"Sarah": "Big", "Daniel": "Big"})
        # Household members who already sit somewhere stay put.
        other = self.table("Other", 5)
        self.seat(plan, daniel, other)
        self.seat(plan, sarah, other, with_household=True)
        self.assertEqual(self.seated(plan), {"Sarah": "Other", "Daniel": "Other"})

    def test_only_drafts_can_be_changed(self):
        table, plan = self.table(), self.plan()
        guest = self.attending("A")
        self.client.post(f"{self.plans}/{plan.id}/submit/")
        response = self.seat(plan, guest, table)
        self.assertEqual((response.status_code, response.json()["code"]), (409, "plan_locked"))

    def test_ids_from_other_events_are_not_found(self):
        plan, table = self.plan(), self.table()
        foreign_guest = self.make_guest("Foreign", "+447700900999", event=self.other_event, rsvp_status="ATTENDING")
        foreign_table = self.table("F", event=self.other_event)
        self.assertEqual(self.seat(plan, foreign_guest, table).status_code, 404)
        self.assertEqual(self.seat(plan, self.attending("Mine"), foreign_table).status_code, 404)

    def test_plans_are_independent(self):
        table, a, b = self.table(), self.plan("A"), self.plan("B")
        guest = self.attending("Sarah")
        self.seat(a, guest, table)
        self.assertEqual(self.seated(b), {})
        self.assertEqual(self.client.get(f"{self.plans}/{b.id}/").json()["stats"]["seated"], 0)


class WorkflowTests(SeatingTestCase):
    def test_submit_approve_reopen(self):
        plan, table = self.plan(), self.table()
        self.seat(plan, self.attending("A"), table)

        self.client.force_authenticate(self.editor)
        submitted = self.client.post(f"{self.plans}/{plan.id}/submit/").json()
        self.assertEqual(submitted["plan"]["status"], "SUBMITTED")
        self.assertEqual(self.client.post(f"{self.plans}/{plan.id}/submit/").json()["code"], "invalid_plan_state")
        denied = self.client.post(f"{self.plans}/{plan.id}/approve/")
        self.assertEqual((denied.status_code, denied.json()["code"]), (403, "permission_denied"))

        self.client.force_authenticate(self.owner)
        approved = self.client.post(f"{self.plans}/{plan.id}/approve/").json()["plan"]
        self.assertEqual((approved["status"], approved["approved_by_name"]), ("APPROVED", "Owner"))
        self.assertIsNotNone(approved["approved_at"])
        self.assertEqual(self.client.delete(f"{self.plans}/{plan.id}/").json()["code"], "plan_locked")

        self.client.force_authenticate(self.editor)  # an editor may not reopen an approved plan
        self.assertEqual(self.client.post(f"{self.plans}/{plan.id}/reopen/").status_code, 403)
        self.client.force_authenticate(self.owner)
        reopened = self.client.post(f"{self.plans}/{plan.id}/reopen/").json()["plan"]
        self.assertEqual((reopened["status"], reopened["approved_by_name"], reopened["approved_at"]), ("DRAFT", "", None))
        self.assertEqual(
            list(AuditLog.objects.filter(action__in=["seating.plan_submitted", "seating.plan_approved", "seating.plan_reopened"]).order_by("created_at").values_list("action", flat=True)),
            ["seating.plan_submitted", "seating.plan_approved", "seating.plan_reopened"],
        )

    def test_an_editor_can_withdraw_a_submitted_plan(self):
        plan = self.plan(status="SUBMITTED")
        self.client.force_authenticate(self.editor)
        self.assertEqual(self.client.post(f"{self.plans}/{plan.id}/reopen/").json()["plan"]["status"], "DRAFT")
        self.assertEqual(self.client.post(f"{self.plans}/{plan.id}/reopen/").json()["code"], "invalid_plan_state")

    def test_only_one_plan_can_be_approved(self):
        first, second = self.plan("First"), self.plan("Second")
        self.assertEqual(self.client.post(f"{self.plans}/{first.id}/approve/").status_code, 200)
        response = self.client.post(f"{self.plans}/{second.id}/approve/")
        self.assertEqual((response.status_code, response.json()["code"]), (409, "another_plan_approved"))
        self.client.post(f"{self.plans}/{first.id}/reopen/")
        self.assertEqual(self.client.post(f"{self.plans}/{second.id}/approve/").status_code, 200)

    def test_a_plan_with_an_overfull_table_cannot_be_submitted_or_approved(self):
        plan, table = self.plan(), self.table(capacity=2)
        for name in ("A", "B", "C"):  # bypass the API check, as a later capacity edit in the admin could
            SeatAssignment.objects.create(seating_plan=plan, seating_table=table, guest=self.attending(name))
        board = self.client.get(f"{self.plans}/{plan.id}/").json()
        self.assertEqual(board["stats"]["over_capacity"], 1)
        for action in ("submit", "approve"):
            response = self.client.post(f"{self.plans}/{plan.id}/{action}/")
            self.assertEqual((response.status_code, response.json()["code"]), (409, "over_capacity"), action)


class ExportTests(SeatingTestCase):
    def test_csv_lists_each_guest_by_table_then_those_without_a_seat(self):
        household = Household.objects.create(event=self.event, name="Haddad")
        plan, table = self.plan("Plan A"), self.table("Table 1", label="=Bride")
        self.seat(plan, self.attending("Sarah", household=household), table)
        self.attending("=Evil()")
        response = self.client.get(f"{self.plans}/{plan.id}/export/")
        self.assertEqual(response["Content-Type"], "text/csv; charset=utf-8")
        lines = response.content.decode().splitlines()
        self.assertEqual(lines[0], "table,table_label,guest,household,plan,plan_status")
        self.assertIn("Table 1,'=Bride,Sarah,Haddad,Plan A,DRAFT", lines)
        self.assertIn("(no table),,'=Evil(),,Plan A,DRAFT", lines)
        self.client.force_authenticate(self.viewer)
        self.assertEqual(self.client.get(f"{self.plans}/{plan.id}/export/").status_code, 200)


class CancellationTests(SeatingTestCase, InvitationTestCase):
    def test_a_guest_who_cancels_gives_up_their_seat_in_every_plan(self):
        table, a, b = self.table(), self.plan("A"), self.plan("B")
        guest = self.attending("Sarah")
        link = Invitation.objects.create(event=self.event, guest=guest, sender_user=self.owner)
        self.seat(a, guest, table)
        self.seat(b, guest, table)
        self.event.starts_at = timezone.now() + timezone.timedelta(days=5)
        self.event.save()
        self.client.force_authenticate(None)

        self.client.post(f"/api/v1/invite/{link.token}/rsvp/", {"status": "CANCELLED"}, format="json")

        self.assertFalse(SeatAssignment.objects.exists())
        released = AuditLog.objects.filter(action="seating.released")
        self.assertEqual(released.count(), 2)
        self.assertEqual(released.first().actor_kind, "SYSTEM")
        self.assertIn("no longer attending", released.first().detail)
        # The log reads cause first: the answer, then the seat it released.
        actions = list(AuditLog.objects.order_by("created_at", "id").values_list("action", flat=True))
        self.assertEqual(actions.index("rsvp.changed") < actions.index("seating.released"), True)


class LayoutTests(SeatingTestCase):
    def add(self, name, **extra):
        return self.client.post(f"{self.tables_url}/", {"name": name, "capacity": 8, **extra}, format="json")

    def chairs(self, plan):
        board = self.client.get(f"{self.plans}/{plan.id}/").json()
        return {g["name"]: g["chair"] for t in board["tables"] for g in t["guests"]}

    def test_new_tables_get_their_own_spot_even_past_the_last_one(self):
        spots = set()
        for n in range(len(SPOTS) + 3):
            row = self.add(f"T{n}").json()
            self.assertEqual((row["shape"], row["length"]), ("ROUND", None))
            spots.add((row["x"], row["z"]))
        self.assertEqual(len(spots), len(SPOTS) + 3)
        self.assertTrue(all(abs(x) <= MAX_X and abs(z) <= MAX_Z for x, z in spots))

    def test_layout_is_saved_and_shown_on_every_plan(self):
        url = f"{self.tables_url}/{self.add('T').json()['id']}/"
        layout = {"shape": "RECTANGLE", "x": -11.5, "z": 4.25, "rotation": 45.0, "length": 3.0, "width": 1.2}
        self.assertEqual(self.client.patch(url, layout, format="json").status_code, 200)
        for plan in (self.plan("A"), self.plan("B")):
            row = self.client.get(f"{self.plans}/{plan.id}/").json()["tables"][0]
            self.assertEqual({k: row[k] for k in layout}, layout)
        self.assertEqual(self.client.patch(url, {"length": None}, format="json").json()["length"], None)

    def test_impossible_layouts_are_refused(self):
        url = f"{self.tables_url}/{self.add('T').json()['id']}/"
        for bad in ({"x": 100}, {"z": -31}, {"x": "nan"}, {"x": None}, {"rotation": 1000}, {"length": 0}, {"shape": "STAR"}):
            self.assertEqual(self.client.patch(url, bad, format="json").status_code, 400, bad)

    def test_viewers_and_outsiders_cannot_move_tables(self):
        url = f"{self.tables_url}/{self.table().id}/"
        self.client.force_authenticate(self.viewer)
        self.assertEqual(self.client.patch(url, {"x": 1}, format="json").status_code, 403)
        self.client.force_authenticate(self.outsider)
        self.assertEqual(self.client.patch(url, {"x": 1}, format="json").status_code, 404)

    def test_guests_keep_their_chair_when_others_come_and_go(self):
        plan, table, other = self.plan(), self.table(capacity=3), self.table("Table 2")
        zoe, mia, adam = self.attending("Zoe"), self.attending("Mia"), self.attending("Adam")
        self.seat(plan, zoe, table)
        self.seat(plan, mia, table)
        self.assertEqual(self.chairs(plan), {"Zoe": 0, "Mia": 1})
        self.seat(plan, zoe, other)
        self.assertEqual(self.chairs(plan), {"Zoe": 0, "Mia": 1})
        self.seat(plan, adam, table)  # takes the chair Zoe left
        self.assertEqual(self.chairs(plan), {"Zoe": 0, "Mia": 1, "Adam": 0})

    def test_guests_seated_before_chairs_existed_get_one_and_keep_it(self):
        plan, table = self.plan(), self.table(capacity=4)
        people = [self.attending(name) for name in ("A", "B", "C")]
        for person in people:
            SeatAssignment.objects.create(seating_plan=plan, seating_table=table, guest=person)
        before = self.chairs(plan)
        self.assertEqual(sorted(before.values()), [0, 1, 2])
        self.seat(plan, people[0], None)
        before.pop("A")
        self.assertEqual(self.chairs(plan), before)

    def test_a_smaller_table_still_gives_everyone_a_different_chair(self):
        plan, table = self.plan(), self.table(capacity=4)
        people = [self.attending(name) for name in ("A", "B", "C", "D")]
        for person in people:
            self.seat(plan, person, table)
        self.seat(plan, people[0], None)
        self.client.patch(f"{self.tables_url}/{table.id}/", {"capacity": 3}, format="json")
        self.assertEqual(self.chairs(plan), {"B": 1, "C": 2, "D": 0})

    def test_existing_tables_are_spread_out_by_the_migration(self):
        for n in range(3):
            self.table(f"Table {n}")
        import_module("seating.migrations.0004_place_existing_tables").place_tables(apps, None)
        self.assertEqual(list(SeatingTable.objects.order_by("name").values_list("x", "z")), SPOTS[:3])
