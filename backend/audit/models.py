import uuid

from django.conf import settings
from django.db import models


class AuditLog(models.Model):
    """Who did what, when. Rows are only ever added, never edited."""

    class ActorKind(models.TextChoices):
        USER = "USER", "Admin"
        GUEST = "GUEST", "Guest (via link)"
        SYSTEM = "SYSTEM", "System"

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
    # Who acted when it was not a signed-in admin: a guest through their link, or the system itself.
    actor_kind = models.CharField(max_length=10, choices=ActorKind.choices, default=ActorKind.USER)
    action = models.CharField(max_length=100)  # "<type>.<what>", e.g. "guest.created", "seating.plan_approved"
    target = models.CharField(max_length=255, blank=True)  # e.g. "Guest:<uuid>"
    # Written out in words when the entry is made, so the log still reads correctly after deletions.
    target_label = models.CharField(max_length=255, blank=True)  # e.g. the guest's name
    detail = models.TextField(blank=True)  # e.g. "Status changed from PENDING to ATTENDING"
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["event", "-created_at"])]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise RuntimeError("Audit log entries cannot be edited.")
        super().save(*args, **kwargs)

    @property
    def type(self) -> str:
        """The group an entry belongs to (the first part of the action), as shown in the log."""
        prefix = self.action.split(".", 1)[0]
        return "guest" if prefix == "household" else prefix

    def __str__(self):
        return f"{self.actor_user} {self.action} {self.target}"
