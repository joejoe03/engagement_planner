import uuid

from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator
from django.db import models
from django.db.models import Q

from .validators import validate_phone

# Guests younger than this are children: they get no invitation of their own and
# cannot be a household's representative.
CHILD_AGE_LIMIT = 18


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
        if self.representative_id:
            rep = self.representative
            if rep.household_id != self.id or rep.is_child:
                raise ValidationError("The representative must be an adult in this household.")


class Guest(models.Model):
    """A person invited to the event. Guests are not platform users."""

    class RsvpStatus(models.TextChoices):
        PENDING = "PENDING", "Pending"
        ATTENDING = "ATTENDING", "Attending"
        NOT_ATTENDING = "NOT_ATTENDING", "Not attending"
        CANCELLED = "CANCELLED", "Cancelled"

    class Affiliation(models.TextChoices):
        BRIDE = "BRIDE", "Bride"
        GROOM = "GROOM", "Groom"
        BOTH = "BOTH", "Both"
        NEUTRAL = "NEUTRAL", "Neutral"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event = models.ForeignKey("events.Event", on_delete=models.CASCADE, related_name="guests")
    household = models.ForeignKey(
        Household, on_delete=models.SET_NULL, null=True, blank=True, related_name="guests"
    )
    category = models.ForeignKey(
        GuestCategory, on_delete=models.SET_NULL, null=True, blank=True, related_name="guests"
    )
    name = models.CharField(max_length=150)
    # Required for adults (they receive the invitation); optional for children.
    phone = models.CharField(max_length=16, blank=True, validators=[validate_phone])
    age = models.PositiveSmallIntegerField(null=True, blank=True, validators=[MaxValueValidator(120)])
    affiliation = models.CharField(max_length=10, choices=Affiliation.choices, default=Affiliation.NEUTRAL)
    # The CURRENT answer. History lives in invitations.RsvpResponse.
    rsvp_status = models.CharField(max_length=15, choices=RsvpStatus.choices, default=RsvpStatus.PENDING)

    class Meta:
        constraints = [
            # A phone number identifies one guest within an event (blank phones are exempt).
            models.UniqueConstraint(
                fields=["event", "phone"],
                condition=~Q(phone=""),
                name="unique_phone_per_event",
            ),
        ]

    def __str__(self):
        return self.name

    @property
    def is_child(self) -> bool:
        return self.age is not None and self.age < CHILD_AGE_LIMIT

    def clean(self):
        if not self.phone and not self.is_child:
            raise ValidationError({"phone": "A phone number is required for guests aged 18 or over."})
        if self.household_id and self.household.event_id != self.event_id:
            raise ValidationError("Household belongs to a different event.")
        if self.category_id and self.category.event_id != self.event_id:
            raise ValidationError("Category belongs to a different event.")
