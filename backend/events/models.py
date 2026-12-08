import uuid
from zoneinfo import available_timezones

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q


def validate_timezone(value):
    """Reject anything that isn't a real IANA timezone name, e.g. 'Europe/London'."""
    if value not in available_timezones():
        raise ValidationError(f"{value} is not a valid timezone name.")


class Event(models.Model):
    """One wedding / engagement. Everything else in the system hangs off an event."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=200)
    starts_at = models.DateTimeField()
    venue = models.CharField(max_length=200, blank=True)
    # Needed because "cancel until the event starts" must use the event's local time.
    timezone = models.CharField(max_length=64, validators=[validate_timezone])
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_events",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class EventMember(models.Model):
    """Links a platform user to an event with a role (who may do what in this event)."""

    class Role(models.TextChoices):
        OWNER = "OWNER", "Owner"
        EDITOR = "EDITOR", "Editor"
        VIEWER = "VIEWER", "Viewer"

    class Side(models.TextChoices):
        BRIDE = "BRIDE", "Bride"
        GROOM = "GROOM", "Groom"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="memberships",
    )
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name="members")
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.VIEWER)
    # Which side this member sends invitations for (blank = neither).
    sends_for = models.CharField(max_length=10, choices=Side.choices, blank=True)
    is_default_sender = models.BooleanField(default=False)

    class Meta:
        constraints = [
            # A user can be a member of a given event only once.
            models.UniqueConstraint(fields=["user", "event"], name="unique_member_per_event"),
            # At most one default sender per event.
            models.UniqueConstraint(
                fields=["event"],
                condition=Q(is_default_sender=True),
                name="one_default_sender_per_event",
            ),
        ]

    def __str__(self):
        return f"{self.user} - {self.event} ({self.role})"
