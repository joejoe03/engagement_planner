"""Writing to the audit log. Call `record(...)` wherever something worth remembering happens."""

from .models import AuditLog

# The groups shown in the log's type filter. An action's group is the part before the dot.
TYPES = ["rsvp", "invitation", "seating", "whatsapp", "guest", "team", "security"]


def record(event, action, *, actor=None, kind=None, target_label="", target="", detail=""):
    """Add one entry.

    `actor` is the admin who did it. For a guest answering through their link pass
    kind=AuditLog.ActorKind.GUEST; for something the app did on its own, kind=SYSTEM.
    Never put secrets, phone numbers or link tokens in `detail` or `target_label`.
    """
    if actor is not None and not getattr(actor, "is_authenticated", True):
        actor = None
    if kind is None:
        kind = AuditLog.ActorKind.USER if actor is not None else AuditLog.ActorKind.SYSTEM
    return AuditLog.objects.create(
        event_id=getattr(event, "pk", event),
        actor_user=actor,
        actor_kind=kind,
        action=action,
        target=target[:255],
        target_label=target_label[:255],
        detail=detail,
    )
