import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q
from django.utils import timezone

from guests.models import Guest


class SeatingTable(models.Model):
    """A physical table in the venue. Shared by all seating plans of the event."""

    class Shape(models.TextChoices):
        ROUND = "ROUND", "Round"
        RECTANGLE = "RECTANGLE", "Rectangular"
        OVAL = "OVAL", "Oval"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event = models.ForeignKey("events.Event", on_delete=models.CASCADE, related_name="seating_tables")
    name = models.CharField(max_length=100)
    # Who sits here, in words: "Bride's family", "Colleagues". Only for the planners.
    label = models.CharField(max_length=100, blank=True)
    capacity = models.PositiveSmallIntegerField()

    # Where it stands, in metres from the middle of the garden (see layout.py), and its turn in degrees.
    # db_default too, so that code from before this feature can still add tables to the same database.
    shape = models.CharField(max_length=10, choices=Shape.choices, default=Shape.ROUND, db_default=Shape.ROUND)
    x = models.FloatField(default=0, db_default=0)
    z = models.FloatField(default=0, db_default=0)
    rotation = models.FloatField(default=0, db_default=0)
    # Metres. Empty = sized to fit its seats. A round table only uses `length` (its diameter).
    length = models.FloatField(null=True, blank=True)
    width = models.FloatField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["event", "name"], name="unique_table_name_per_event"),
        ]

    def __str__(self):
        return self.name


class SeatingPlan(models.Model):
    """One arrangement of guests onto the tables. An event can have several."""

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        SUBMITTED = "SUBMITTED", "Submitted for approval"
        APPROVED = "APPROVED", "Approved"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event = models.ForeignKey("events.Event", on_delete=models.CASCADE, related_name="seating_plans")
    name = models.CharField(max_length=150)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT)
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="approved_plans",
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        constraints = [
            # One final plan: approving a second one means reopening the first.
            models.UniqueConstraint(
                fields=["event"],
                condition=Q(status="APPROVED"),
                name="one_approved_plan_per_event",
            ),
        ]

    def __str__(self):
        return self.name


class SeatAssignment(models.Model):
    """Puts one guest on one table within one plan."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    seating_plan = models.ForeignKey(SeatingPlan, on_delete=models.CASCADE, related_name="assignments")
    seating_table = models.ForeignKey(SeatingTable, on_delete=models.CASCADE, related_name="assignments")
    guest = models.ForeignKey(Guest, on_delete=models.CASCADE, related_name="seat_assignments")
    # Which chair the guest is shown on, from 0. Picked automatically: read it through layout.resolve_chairs.
    chair = models.PositiveSmallIntegerField(null=True, blank=True)

    class Meta:
        constraints = [
            # In one plan, a guest sits at exactly one table.
            models.UniqueConstraint(fields=["seating_plan", "guest"], name="one_seat_per_guest_per_plan"),
        ]

    def __str__(self):
        return f"{self.guest} @ {self.seating_table}"

    def clean(self):
        if not (self.seating_plan_id and self.seating_table_id and self.guest_id):
            return
        event_id = self.seating_plan.event_id
        if self.seating_table.event_id != event_id or self.guest.event_id != event_id:
            raise ValidationError("Plan, table and guest must all belong to the same event.")
        # Capacity: count the other seats at this table in this plan.
        taken = (
            SeatAssignment.objects.filter(
                seating_plan=self.seating_plan, seating_table=self.seating_table
            )
            .exclude(pk=self.pk)
            .count()
        )
        if taken >= self.seating_table.capacity:
            raise ValidationError(f"{self.seating_table} is full.")
