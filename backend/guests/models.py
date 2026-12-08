import uuid

from django.core.exceptions import ValidationError
from django.db import models


class GuestCategory(models.Model):
    """e.g. 'Bride family', 'Groom friends', 'Colleagues'."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event = models.ForeignKey("events.Event", on_delete=models.CASCADE, related_name="guest_categories")
    name = models.CharField(max_length=100)

    class Meta:
        verbose_name_plural = "guest categories"
        constraints = [
            models.UniqueConstraint(fields=["event", "name"], name="unique_category_name_per_event"),
        ]

    def __str__(self):
        return self.name


class Household(models.Model):
    """A group invited together, e.g. a family. One guest answers for them."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event = models.ForeignKey("events.Event", on_delete=models.CASCADE, related_name="households")
    name = models.CharField(max_length=150)
    representative = models.ForeignKey(
        "Guest",  # a string, because Guest is defined further down this file
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="represents",
    )

    def __str__(self):
        return self.name

    def clean(self):
        if self.representative_id and self.representative.household_id != self.id:
            raise ValidationError("The representative must be a member of this household.")


class Guest(models.Model):
    """A person invited to the event. Guests are not platform users."""

    class RsvpStatus(models.TextChoices):
        PENDING = "PENDING", "Pending"
        ATTENDING = "ATTENDING", "Attending"
        NOT_ATTENDING = "NOT_ATTENDING", "Not attending"
        CANCELLED = "CANCELLED", "Cancelled"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event = models.ForeignKey("events.Event", on_delete=models.CASCADE, related_name="guests")
    household = models.ForeignKey(
        Household, on_delete=models.SET_NULL, null=True, blank=True, related_name="guests"
    )
    category = models.ForeignKey(
        GuestCategory, on_delete=models.SET_NULL, null=True, blank=True, related_name="guests"
    )
    name = models.CharField(max_length=150)
    phone = models.CharField(max_length=32, blank=True)
    age = models.PositiveSmallIntegerField(null=True, blank=True)  # "child" will be computed from this
    affiliation = models.CharField(max_length=100, blank=True)  # e.g. "Bride's cousin"
    # The CURRENT answer. History lives in invitations.RsvpResponse.
    rsvp_status = models.CharField(max_length=15, choices=RsvpStatus.choices, default=RsvpStatus.PENDING)

    def __str__(self):
        return self.name

    def clean(self):
        if self.household_id and self.household.event_id != self.event_id:
            raise ValidationError("Household belongs to a different event.")
        if self.category_id and self.category.event_id != self.event_id:
            raise ValidationError("Category belongs to a different event.")
