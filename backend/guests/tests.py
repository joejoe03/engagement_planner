import io

from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import User
from events.models import Event, EventMember

from .models import Guest, GuestCategory, Household

PASSWORD = "S3cret-pass-xyz"


class GuestApiTestCase(APITestCase):
    """Two events, a user per role, and helpers. Each test starts from a clean database."""

    def setUp(self):
        self.owner = self.make_user("owner")
        self.editor = self.make_user("editor")
        self.viewer = self.make_user("viewer")
        self.outsider = self.make_user("outsider")

        self.event = self.make_event("Wedding", self.owner)
        EventMember.objects.create(user=self.editor, event=self.event, role="EDITOR")
        EventMember.objects.create(user=self.viewer, event=self.event, role="VIEWER")

        self.other_event = self.make_event("Other wedding", self.outsider)
        self.base = f"/api/v1/events/{self.event.id}"
        self.client.force_authenticate(self.editor)

    @staticmethod
    def make_user(username):
        return User.objects.create_user(username, PASSWORD, full_name=username.title())

    @staticmethod
    def make_event(name, owner):
        event = Event.objects.create(name=name, starts_at=timezone.now(), timezone="UTC", created_by=owner)
        EventMember.objects.create(user=owner, event=event, role="OWNER")
        return event

    def make_guest(self, name="Sarah", phone="+447700900123", event=None, **extra):
        return Guest.objects.create(event=event or self.event, name=name, phone=phone, **extra)

    def upload(self, text, url=None, **query):
        file = SimpleUploadedFile("guests.csv", text.encode("utf-8"), content_type="text/csv")
        return self.client.post(url or f"{self.base}/guests/import/", {"file": file}, format="multipart", QUERY_STRING="&".join(f"{k}={v}" for k, v in query.items()))


class AccessTests(GuestApiTestCase):
    def test_non_member_gets_404(self):
        self.client.force_authenticate(self.outsider)
        for path in ("categories", "households", "guests", "guests/export"):
            response = self.client.get(f"{self.base}/{path}/")
            self.assertEqual(response.status_code, 404, path)
            self.assertEqual(response.json()["code"], "event_not_found")

    def test_anonymous_is_rejected(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(f"{self.base}/guests/").json()["code"], "not_authenticated")

    def test_viewer_can_read_but_not_write(self):
        self.make_guest()
        self.client.force_authenticate(self.viewer)
        self.assertEqual(self.client.get(f"{self.base}/guests/").status_code, 200)
        self.assertEqual(self.client.get(f"{self.base}/guests/export/").status_code, 200)
        for path, body in (("categories", {"name": "X"}), ("households", {"name": "X"}), ("guests", {"name": "X"})):
            response = self.client.post(f"{self.base}/{path}/", body, format="json")
            self.assertEqual(response.status_code, 403, path)
        self.assertEqual(self.upload("name,phone\n").status_code, 403)

    def test_ids_from_another_event_are_404(self):
        foreign = self.make_guest("Foreign", "+447700900999", event=self.other_event)
        response = self.client.get(f"{self.base}/guests/{foreign.id}/")
        self.assertEqual((response.status_code, response.json()["code"]), (404, "not_found"))
        self.assertEqual(self.client.delete(f"{self.base}/guests/{foreign.id}/").status_code, 404)
        self.assertTrue(Guest.objects.filter(pk=foreign.pk).exists())


class CategoryTests(GuestApiTestCase):
    def test_crud(self):
        created = self.client.post(f"{self.base}/categories/", {"name": "Family"}, format="json")
        self.assertEqual(created.status_code, 201)
        self.assertEqual(set(created.json()), {"id", "name"})
        url = f"{self.base}/categories/{created.json()['id']}/"
        self.assertEqual(self.client.patch(url, {"name": "Close family"}, format="json").json()["name"], "Close family")
        self.assertEqual(self.client.get(f"{self.base}/categories/").json()["count"], 1)
        self.assertEqual(self.client.delete(url).status_code, 204)

    def test_duplicate_name_in_same_event_is_rejected_but_allowed_in_another(self):
        GuestCategory.objects.create(event=self.event, name="Family")
        GuestCategory.objects.create(event=self.other_event, name="Friends")
        response = self.client.post(f"{self.base}/categories/", {"name": "family"}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("name", response.json()["fields"])
        self.assertEqual(self.client.post(f"{self.base}/categories/", {"name": "Friends"}, format="json").status_code, 201)

    def test_deleting_a_category_keeps_its_guests(self):
        category = GuestCategory.objects.create(event=self.event, name="Family")
        guest = self.make_guest(category=category)
        self.client.delete(f"{self.base}/categories/{category.id}/")
        guest.refresh_from_db()
        self.assertIsNone(guest.category_id)


class GuestTests(GuestApiTestCase):
    payload = {"name": "Sarah Haddad", "phone": "+447700900123", "age": 34, "affiliation": "BRIDE"}

    def post(self, **overrides):
        return self.client.post(f"{self.base}/guests/", {**self.payload, **overrides}, format="json")

    def test_create_returns_the_documented_shape(self):
        response = self.post()
        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            set(response.json()),
            {"id", "household_id", "category_id", "name", "phone", "age", "is_child", "affiliation", "rsvp_status"},
        )
        self.assertEqual(response.json()["rsvp_status"], "PENDING")
        self.assertFalse(response.json()["is_child"])

    def test_phone_is_normalised(self):
        self.assertEqual(self.post(phone="+44 (7700) 900-123").json()["phone"], "+447700900123")

    def test_invalid_phone_is_rejected(self):
        for bad in ("07700900123", "+44", "abc", "+4477009001234567890"):
            response = self.post(phone=bad)
            self.assertEqual(response.status_code, 400, bad)
            self.assertIn("phone", response.json()["fields"])

    def test_phone_must_be_unique_within_the_event(self):
        self.post()
        response = self.post(name="Someone else")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["fields"]["phone"], ["This phone number is already used in this event."])
        # ...but another event may use the same number
        self.make_guest("Same number", "+447700900123", event=self.other_event)

    def test_adults_need_a_phone_children_do_not(self):
        self.assertEqual(self.post(phone="").status_code, 400)
        self.assertEqual(self.post(phone="", age=None, name="Unknown age").status_code, 400)
        child = self.post(phone="", age=9, name="Daniel")
        self.assertEqual(child.status_code, 201)
        self.assertTrue(child.json()["is_child"])

    def test_rsvp_status_cannot_be_set_through_this_endpoint(self):
        self.assertEqual(self.post(rsvp_status="ATTENDING").json()["rsvp_status"], "PENDING")
        guest = self.make_guest("Other", "+447700900555")
        response = self.client.patch(f"{self.base}/guests/{guest.id}/", {"rsvp_status": "ATTENDING"}, format="json")
        self.assertEqual(response.json()["rsvp_status"], "PENDING")

    def test_household_and_category_must_belong_to_this_event(self):
        foreign_household = Household.objects.create(event=self.other_event, name="X")
        foreign_category = GuestCategory.objects.create(event=self.other_event, name="X")
        self.assertIn("household_id", self.post(household_id=str(foreign_household.id)).json()["fields"])
        self.assertIn("category_id", self.post(category_id=str(foreign_category.id)).json()["fields"])

    def test_bad_affiliation_and_age(self):
        self.assertIn("affiliation", self.post(affiliation="FRIEND").json()["fields"])
        self.assertIn("age", self.post(age=500).json()["fields"])
        self.assertIn("age", self.post(age=-1).json()["fields"])

    def test_patch_one_field_does_not_revalidate_the_rest(self):
        guest = Guest.objects.create(event=self.event, name="Legacy", phone="")  # adult without phone
        response = self.client.patch(f"{self.base}/guests/{guest.id}/", {"name": "Renamed"}, format="json")
        self.assertEqual(response.status_code, 200)

    def test_filters_search_and_ordering(self):
        family = GuestCategory.objects.create(event=self.event, name="Family")
        self.make_guest("Sarah", "+447700900001", affiliation="BRIDE", category=family, age=34)
        self.make_guest("Omar", "+447700900002", affiliation="GROOM", age=40, rsvp_status="ATTENDING")
        self.make_guest("Layla", "+447700900003", affiliation="BRIDE", age=20)
        names = lambda **q: [g["name"] for g in self.client.get(f"{self.base}/guests/", q).json()["results"]]  # noqa: E731

        self.assertEqual(names(), ["Layla", "Omar", "Sarah"])
        self.assertEqual(names(search="sar"), ["Sarah"])
        self.assertEqual(names(search="900002"), ["Omar"])
        self.assertEqual(names(affiliation="BRIDE"), ["Layla", "Sarah"])
        self.assertEqual(names(rsvp_status="ATTENDING"), ["Omar"])
        self.assertEqual(names(category=str(family.id)), ["Sarah"])
        self.assertEqual(names(ordering="-age"), ["Omar", "Sarah", "Layla"])

    def test_bad_filter_values_are_400_not_500(self):
        for query in ({"category": "nope"}, {"household": "1"}, {"affiliation": "X"}, {"rsvp_status": "X"}):
            response = self.client.get(f"{self.base}/guests/", query)
            self.assertEqual(response.status_code, 400, query)
            self.assertEqual(response.json()["code"], "validation_error")

    def test_pagination_page_size_is_capped(self):
        for i in range(3):
            self.make_guest(f"G{i}", f"+44770090010{i}")
        data = self.client.get(f"{self.base}/guests/", {"page_size": 2}).json()
        self.assertEqual((data["count"], len(data["results"])), (3, 2))
        self.assertIsNotNone(data["next"])
        self.assertEqual(len(self.client.get(f"{self.base}/guests/", {"page_size": 100000}).json()["results"]), 3)

    def test_delete(self):
        guest = self.make_guest()
        self.assertEqual(self.client.delete(f"{self.base}/guests/{guest.id}/").status_code, 204)


class HouseholdTests(GuestApiTestCase):
    def setUp(self):
        super().setUp()
        self.household = Household.objects.create(event=self.event, name="Haddad family")
        self.url = f"{self.base}/households/{self.household.id}/"

    def add(self, name, phone, age, **extra):
        return self.make_guest(name, phone, age=age, household=self.household, **extra)

    def test_create_and_list_show_member_count(self):
        self.add("Sarah", "+447700900001", 34)
        self.add("Daniel", "", 9)
        created = self.client.post(f"{self.base}/households/", {"name": "New"}, format="json")
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()["member_count"], 0)
        self.assertNotIn("members", created.json())
        listing = {h["name"]: h["member_count"] for h in self.client.get(f"{self.base}/households/").json()["results"]}
        self.assertEqual(listing, {"Haddad family": 2, "New": 0})

    def test_detail_lists_members(self):
        self.add("Sarah", "+447700900001", 34)
        self.add("Daniel", "", 9)
        members = self.client.get(self.url).json()["members"]
        self.assertEqual([m["name"] for m in members], ["Daniel", "Sarah"])
        self.assertEqual(set(members[0]), {"id", "name", "age", "is_child", "rsvp_status"})
        self.assertTrue(members[0]["is_child"])

    def test_representative_rules(self):
        adult = self.add("Sarah", "+447700900001", 34)
        child = self.add("Daniel", "", 9)
        stranger = self.make_guest("Stranger", "+447700900002")

        for guest in (child, stranger):
            response = self.client.patch(self.url, {"representative_id": str(guest.id)}, format="json")
            self.assertEqual(response.status_code, 400)
            self.assertEqual(response.json()["fields"]["representative_id"], ["Must be an adult in this household."])

        ok = self.client.patch(self.url, {"representative_id": str(adult.id)}, format="json")
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.json()["representative_id"], str(adult.id))
        self.assertIn("members", ok.json())

    def test_cannot_pick_a_representative_on_create(self):
        guest = self.make_guest()
        response = self.client.post(
            f"{self.base}/households/", {"name": "X", "representative_id": str(guest.id)}, format="json"
        )
        self.assertEqual(response.status_code, 400)

    def test_first_adult_becomes_representative_automatically(self):
        self.add("Daniel", "", 9)
        self.household.refresh_from_db()
        self.assertIsNone(self.household.representative_id)
        sarah = self.client.post(
            f"{self.base}/guests/",
            {"name": "Sarah", "phone": "+447700900001", "age": 34, "household_id": str(self.household.id)},
            format="json",
        ).json()
        self.household.refresh_from_db()
        self.assertEqual(str(self.household.representative_id), sarah["id"])

    def test_moving_the_representative_out_clears_the_role(self):
        sarah = self.add("Sarah", "+447700900001", 34)
        self.household.representative = sarah
        self.household.save()
        self.client.patch(f"{self.base}/guests/{sarah.id}/", {"household_id": None}, format="json")
        self.household.refresh_from_db()
        self.assertIsNone(self.household.representative_id)

    def test_removing_the_representative_hands_the_role_to_another_adult(self):
        sarah = self.add("Sarah", "+447700900001", 34)
        omar = self.add("Omar", "+447700900002", 36)
        self.add("Daniel", "", 9)
        self.household.representative = sarah
        self.household.save()
        response = self.client.patch(f"{self.base}/guests/{sarah.id}/", {"household_id": None}, format="json")
        self.assertEqual(response.status_code, 200)
        self.household.refresh_from_db()
        self.assertEqual(self.household.representative_id, omar.id)
        sarah.refresh_from_db()
        self.assertIsNone(sarah.household_id)

    def test_deleting_a_household_keeps_the_guests(self):
        guest = self.add("Sarah", "+447700900001", 34)
        self.assertEqual(self.client.delete(self.url).status_code, 204)
        guest.refresh_from_db()
        self.assertIsNone(guest.household_id)


class ImportExportTests(GuestApiTestCase):
    GOOD = (
        "name,phone,age,affiliation,category,household\n"
        "Sarah Haddad,+44 7700 900123,34,bride,Family,Haddad family\n"
        "Daniel Haddad,,9,BRIDE,Family,Haddad family\n"
        "Omar Aziz,+447700900124,40,GROOM,Friends,\n"
    )

    def test_dry_run_creates_nothing(self):
        response = self.upload(self.GOOD, dry_run="true")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"created": 3, "errors": []})
        self.assertEqual(Guest.objects.count(), 0)
        self.assertEqual(GuestCategory.objects.count(), 0)

    def test_import_creates_guests_categories_and_households(self):
        response = self.upload(self.GOOD)
        self.assertEqual(response.json(), {"created": 3, "errors": []})
        self.assertEqual(Guest.objects.filter(event=self.event).count(), 3)
        self.assertEqual(set(GuestCategory.objects.values_list("name", flat=True)), {"Family", "Friends"})
        household = Household.objects.get(name="Haddad family")
        self.assertEqual(household.guests.count(), 2)
        self.assertEqual(household.representative.name, "Sarah Haddad")  # the first adult
        self.assertEqual(Guest.objects.get(name="Sarah Haddad").phone, "+447700900123")

    def test_one_bad_row_imports_nothing_and_reports_row_numbers(self):
        text = (
            "name,phone,age,affiliation\n"
            "Good,+447700900001,30,BRIDE\n"
            "No phone,,30,BRIDE\n"
            "Bad affiliation,+447700900002,30,FRIEND\n"
            "Dup,+447700900001,30,BRIDE\n"
        )
        response = self.upload(text)
        self.assertEqual(response.status_code, 400)
        body = response.json()
        self.assertEqual(body["code"], "import_invalid")
        self.assertEqual(body["detail"], "3 rows have problems. Nothing was imported.")
        self.assertEqual(
            [(e["row"], e["field"]) for e in body["errors"]], [(3, "phone"), (4, "affiliation"), (5, "phone")]
        )
        self.assertEqual(Guest.objects.count(), 0)

    def test_existing_phone_is_a_row_error(self):
        self.make_guest("Existing", "+447700900001")
        response = self.upload("name,phone\nNew,+447700900001\n")
        self.assertEqual(response.json()["errors"][0]["message"], "This phone number is already used in this event.")

    def test_bad_files_are_rejected_cleanly(self):
        for text, fragment in (
            ("name,age\nA,3\n", "header"),
            ("name,phone,hack\nA,+447700900001,x\n", "Unknown column"),
            ("name,phone\n" + "A,+447700900001\n" * 2001, "Too many rows"),
        ):
            response = self.upload(text)
            self.assertEqual(response.status_code, 400, fragment)
            self.assertIn(fragment, response.json()["fields"]["file"][0])
        binary = SimpleUploadedFile("x.csv", b"\xff\xfe\x00bad", content_type="text/csv")
        self.assertEqual(self.client.post(f"{self.base}/guests/import/", {"file": binary}, format="multipart").status_code, 400)
        self.assertEqual(self.client.post(f"{self.base}/guests/import/", {}, format="multipart").status_code, 400)

    def test_oversized_upload_is_rejected(self):
        big = SimpleUploadedFile("big.csv", b"name,phone\n" + b"x" * 1_100_000, content_type="text/csv")
        response = self.client.post(f"{self.base}/guests/import/", {"file": big}, format="multipart")
        self.assertEqual(response.status_code, 400)

    def test_export_matches_import_columns_and_round_trips(self):
        self.upload(self.GOOD)
        response = self.client.get(f"{self.base}/guests/export/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response["Content-Type"].startswith("text/csv"))
        self.assertIn("attachment", response["Content-Disposition"])
        text = response.content.decode()
        self.assertEqual(text.splitlines()[0], "name,phone,age,affiliation,category,household,rsvp_status")
        self.assertIn("Sarah Haddad,+447700900123,34,BRIDE,Family,Haddad family,PENDING", text)

        Guest.objects.all().delete()
        self.assertEqual(self.upload(text).json(), {"created": 3, "errors": []})

    def test_export_neutralises_spreadsheet_formulas(self):
        self.make_guest('=HYPERLINK("http://evil.example")', "+447700900001")
        self.make_guest("@SUM(1)", "+447700900002")
        self.make_guest("-2+3", "+447700900003")
        text = self.client.get(f"{self.base}/guests/export/").content.decode()
        for line in text.splitlines()[1:]:
            self.assertTrue(line.startswith(("'", '"\'')), line)
        self.assertIn("+447700900001", text)  # phone numbers stay untouched

    def test_export_only_contains_this_events_guests(self):
        self.make_guest("Mine", "+447700900001")
        self.make_guest("Theirs", "+447700900002", event=self.other_event)
        text = self.client.get(f"{self.base}/guests/export/").content.decode()
        self.assertIn("Mine", text)
        self.assertNotIn("Theirs", text)


class ModelTests(GuestApiTestCase):
    def test_is_child_boundary(self):
        self.assertTrue(Guest(age=17).is_child)
        self.assertFalse(Guest(age=18).is_child)
        self.assertFalse(Guest(age=None).is_child)
