import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from guests.models import Guest

from .tokens import build_token, hash_token


class Invitation(models.Model):
    """The personal invitation link of one guest."""

    class Status(models.TextChoices):
        CREATED = "CREATED", "Created"
        SENT = "SENT", "Sent"
        VIEWED = "VIEWED", "Viewed"
        REVOKED = "REVOKED", "Revoked"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event = models.ForeignKey("events.Event", on_delete=models.CASCADE, related_name="invitations")
    guest = models.OneToOneField(Guest, on_delete=models.CASCADE, related_name="invitation")
    # The platform user whose number sends this invitation (bride side / groom side).
    sender_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="sent_invitations",
    )
    token_hash = models.CharField(max_length=64, unique=True, editable=False)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.CREATED)
    sent_at = models.DateTimeField(null=True, blank=True)
    viewed_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Invitation for {self.guest}"

    @property
    def token(self) -> str:
        """Rebuild the link token (never stored, only its hash is)."""
        return build_token(self.id)

    def save(self, *args, **kwargs):
        if not self.token_hash:
            self.token_hash = hash_token(build_token(self.id))
        super().save(*args, **kwargs)

    def clean(self):
        if self.guest_id and self.guest.event_id != self.event_id:
            raise ValidationError("Guest belongs to a different event.")


class RsvpResponse(models.Model):
    """History of every answer a guest gave. Guest.rsvp_status is the latest one."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    guest = models.ForeignKey(Guest, on_delete=models.CASCADE, related_name="rsvp_responses")
    status = models.CharField(max_length=15, choices=Guest.RsvpStatus.choices)
    changed_at = models.DateTimeField(auto_now_add=True)
    # Empty when the guest answered through their own link.
    changed_by_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="rsvp_changes",
    )

    class Meta:
        ordering = ["-changed_at"]

    def __str__(self):
        return f"{self.guest} -> {self.status}"
