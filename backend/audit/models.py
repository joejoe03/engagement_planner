import uuid

from django.conf import settings
from django.db import models


class AuditLog(models.Model):
    """Who did what, when. Rows are only ever added, never edited."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event = models.ForeignKey("events.Event", on_delete=models.CASCADE, related_name="audit_logs")
    # SET_NULL: if a user is deleted, the log row stays.
    actor_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    action = models.CharField(max_length=100)  # e.g. "guest.created", "plan.approved"
    target = models.CharField(max_length=255, blank=True)  # e.g. "Guest:<uuid>"
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["event", "-created_at"])]

    def __str__(self):
        return f"{self.actor_user} {self.action} {self.target}"
