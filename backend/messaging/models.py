import uuid

from django.conf import settings
from django.db import models


class WhatsAppSession(models.Model):
    """One admin's connected WhatsApp number (via WaSender). One session per user."""

    class Status(models.TextChoices):
        DISCONNECTED = "DISCONNECTED", "Disconnected"
        CONNECTING = "CONNECTING", "Connecting (waiting for QR scan)"
        CONNECTED = "CONNECTED", "Connected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="whatsapp_session"
    )
    phone_number = models.CharField(max_length=32, blank=True)
    wasender_session_id = models.CharField(max_length=100, blank=True)
    status = models.CharField(max_length=15, choices=Status.choices, default=Status.DISCONNECTED)
    # Stored encrypted by the application before saving. Never keep this in plain text.
    api_key_encrypted = models.TextField(blank=True)
    last_connected_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"{self.user} ({self.phone_number or 'no number'})"


class WhatsAppMessage(models.Model):
    """One attempt to send an invitation. A resend creates a NEW row (see resend_of)."""

    class Status(models.TextChoices):
        QUEUED = "QUEUED", "Queued"
        SENT = "SENT", "Sent"
        DELIVERED = "DELIVERED", "Delivered"
        FAILED = "FAILED", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event = models.ForeignKey("events.Event", on_delete=models.CASCADE, related_name="whatsapp_messages")
    invitation = models.ForeignKey(
        "invitations.Invitation", on_delete=models.CASCADE, related_name="messages"
    )
    session = models.ForeignKey(WhatsAppSession, on_delete=models.PROTECT, related_name="messages")
    sender_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="sent_messages"
    )
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.QUEUED)
    attempts = models.PositiveSmallIntegerField(default=0)
    # When we last tried to send it. The per-number rate limit counts these.
    attempted_at = models.DateTimeField(null=True, blank=True)
    last_error = models.TextField(blank=True)
    queued_at = models.DateTimeField(auto_now_add=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    wasender_message_id = models.CharField(max_length=100, blank=True, db_index=True)
    resend_of = models.ForeignKey(
        "self", on_delete=models.SET_NULL, null=True, blank=True, related_name="resends"
    )

    class Meta:
        indexes = [models.Index(fields=["event", "status"])]  # dashboard: "which were not sent"

    def __str__(self):
        return f"{self.invitation} [{self.status}]"


class WhatsAppWebhookEvent(models.Model):
    """Raw callback received from WaSender. Kept so we can debug and replay."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    # May be empty if the callback can't be matched to one of our sessions.
    session = models.ForeignKey(
        WhatsAppSession,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="webhook_events",
    )
    event_type = models.CharField(max_length=100)
    payload = models.JSONField()
    signature_valid = models.BooleanField(default=False)
    received_at = models.DateTimeField(auto_now_add=True)
    processed_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"{self.event_type} @ {self.received_at:%Y-%m-%d %H:%M}"
