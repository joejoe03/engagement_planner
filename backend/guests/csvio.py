"""CSV import and export for guests.

Security notes:
  * Uploads are size- and row-limited and parsed with the csv module only.
  * Exports neutralise "formula injection": a cell that starts with = + - @ is
    prefixed with an apostrophe so Excel/Sheets show it as text instead of running it.
    Phone numbers are exempt because validation already guarantees "+" and digits only.
"""

import csv
import io
from dataclasses import dataclass, field

from django.db import transaction
from rest_framework import serializers

from .models import Guest, GuestCategory, Household
from .serializers import PhoneField
from .validators import PHONE_PATTERN

MAX_UPLOAD_BYTES = 1_000_000
MAX_ROWS = 2000
REQUIRED_COLUMNS = {"name", "phone"}
IMPORT_COLUMNS = ["name", "phone", "age", "affiliation", "category", "household"]
# Present in our own export; accepted (and ignored) so an export can be re-imported.
IGNORED_COLUMNS = {"rsvp_status"}
EXPORT_COLUMNS = [*IMPORT_COLUMNS, "rsvp_status"]


class UploadProblem(Exception):
    """The whole file is unusable (not one row)."""


@dataclass
class ImportResult:
    created: int = 0
    errors: list[dict] = field(default_factory=list)


class RowSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    phone = PhoneField()
    age = serializers.IntegerField(min_value=0, max_value=120, required=False, allow_null=True)
    affiliation = serializers.ChoiceField(choices=Guest.Affiliation.choices, default=Guest.Affiliation.NEUTRAL)
    category = serializers.CharField(max_length=100, required=False, allow_blank=True)
    household = serializers.CharField(max_length=150, required=False, allow_blank=True)


def csv_safe(value: str) -> str:
    if value[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


# --------------------------------------------------------------------------- export


def export_rows(event):
    guests = (
        Guest.objects.filter(event=event).select_related("household", "category").order_by("name", "id")
    )
    for guest in guests:
        phone = guest.phone if PHONE_PATTERN.fullmatch(guest.phone) else csv_safe(guest.phone)
        yield [
            csv_safe(guest.name),
            phone,
            "" if guest.age is None else guest.age,
            guest.affiliation,
            csv_safe(guest.category.name) if guest.category else "",
            csv_safe(guest.household.name) if guest.household else "",
            guest.rsvp_status,
        ]


def write_export(event, stream) -> None:
    writer = csv.writer(stream)
    writer.writerow(EXPORT_COLUMNS)
    writer.writerows(export_rows(event))


# --------------------------------------------------------------------------- import


def _read_rows(uploaded) -> list[tuple[int, dict]]:
    if uploaded.size > MAX_UPLOAD_BYTES:
        raise UploadProblem("The file is too large (limit 1 MB).")
    try:
        text = uploaded.read().decode("utf-8-sig")
    except UnicodeDecodeError:
        raise UploadProblem("The file must be a UTF-8 encoded CSV.")

    reader = csv.DictReader(io.StringIO(text))
    header = [h.strip().lower() for h in (reader.fieldnames or [])]
    if not REQUIRED_COLUMNS <= set(header):
        raise UploadProblem("The header row must contain at least: name, phone.")
    unknown = set(header) - set(IMPORT_COLUMNS) - IGNORED_COLUMNS
    if unknown:
        raise UploadProblem(f"Unknown column: {sorted(unknown)[0]}.")
    reader.fieldnames = header

    rows = []
    for row in reader:
        if len(rows) >= MAX_ROWS:
            raise UploadProblem(f"Too many rows (limit {MAX_ROWS}).")
        # Row 1 is the header, so the first data row is row 2: it matches the spreadsheet.
        values = {k: (v or "").strip() for k, v in row.items() if k and k not in IGNORED_COLUMNS}
        if any(values.values()):  # skip completely blank lines
            rows.append((reader.line_num, values))
    return rows


def run_import(event, uploaded, dry_run: bool) -> ImportResult:
    """Validate every row; create nothing unless ALL rows are valid (and dry_run is false)."""
    rows = _read_rows(uploaded)
    result = ImportResult()
    existing_phones = set(Guest.objects.filter(event=event).exclude(phone="").values_list("phone", flat=True))
    seen_phones: set[str] = set()
    valid: list[dict] = []

    for number, values in rows:
        values = {k: v for k, v in values.items() if v != "" or k in ("name", "phone")}
        if "affiliation" in values:
            values["affiliation"] = values["affiliation"].upper()
        serializer = RowSerializer(data=values)
        if not serializer.is_valid():
            for name, messages in serializer.errors.items():
                result.errors.append({"row": number, "field": name, "message": str(messages[0])})
            continue

        data = serializer.validated_data
        age = data.get("age")
        phone = data["phone"]
        if not phone and not (age is not None and age < 18):
            result.errors.append(
                {"row": number, "field": "phone", "message": "A phone number is required for guests aged 18 or over."}
            )
            continue
        if phone and phone in existing_phones:
            result.errors.append(
                {"row": number, "field": "phone", "message": "This phone number is already used in this event."}
            )
            continue
        if phone and phone in seen_phones:
            result.errors.append(
                {"row": number, "field": "phone", "message": "This phone number appears twice in the file."}
            )
            continue
        if phone:
            seen_phones.add(phone)
        valid.append(data)

    if result.errors:
        return result

    result.created = len(valid)
    if not dry_run:
        _create_guests(event, valid)
    return result


@transaction.atomic
def _create_guests(event, rows: list[dict]) -> None:
    categories = {c.name.lower(): c for c in GuestCategory.objects.filter(event=event)}
    households = {h.name.lower(): h for h in Household.objects.filter(event=event)}
    first_adult: dict[str, Guest] = {}
    guests = []

    for data in rows:
        category = household = None
        if data.get("category"):
            key = data["category"].lower()
            category = categories.get(key) or categories.setdefault(
                key, GuestCategory.objects.create(event=event, name=data["category"])
            )
        if data.get("household"):
            key = data["household"].lower()
            household = households.get(key) or households.setdefault(
                key, Household.objects.create(event=event, name=data["household"])
            )
        guest = Guest(
            event=event,
            household=household,
            category=category,
            name=data["name"],
            phone=data["phone"],
            age=data.get("age"),
            affiliation=data["affiliation"],
        )
        guests.append(guest)
        if household and not guest.is_child:
            first_adult.setdefault(household.name.lower(), guest)

    Guest.objects.bulk_create(guests)
    for key, guest in first_adult.items():
        household = households[key]
        if household.representative_id is None:
            household.representative = guest
            household.save(update_fields=["representative"])
