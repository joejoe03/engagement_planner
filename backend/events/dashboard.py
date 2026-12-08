"""GET /events/{event_id}/dashboard/ : the numbers behind the dashboard screen, in one request."""

from zoneinfo import ZoneInfo

from django.db.models import Count, Q
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from audit.models import AuditLog
from audit.serializers import AuditLogSerializer
from guests.models import CHILD_AGE_LIMIT, Guest
from invitations.models import Invitation
from invitations.services import adult_guests
from messaging.models import WhatsAppMessage
from messaging.services import leaf_messages
from seating import services as seating

from .permissions import EventScopedMixin

Rsvp = Guest.RsvpStatus
RECENT_ACTIVITY = 5


def _sides(event):
    """Attending / total for the bride's side, the groom's side and everyone else."""
    counts = {}
    for row in Guest.objects.filter(event=event).values("affiliation").annotate(
        total=Count("id"), attending=Count("id", filter=Q(rsvp_status=Rsvp.ATTENDING))
    ):
        counts[row["affiliation"]] = row
    def pick(*keys):
        return {
            "total": sum(counts.get(k, {}).get("total", 0) for k in keys),
            "attending": sum(counts.get(k, {}).get("attending", 0) for k in keys),
        }
    return [
        {"key": "BRIDE", **pick(Guest.Affiliation.BRIDE)},
        {"key": "GROOM", **pick(Guest.Affiliation.GROOM)},
        {"key": "OTHER", **pick(Guest.Affiliation.BOTH, Guest.Affiliation.NEUTRAL)},
    ]


def _days_until(event) -> int:
    """Whole calendar days until the event's date, in the event's own timezone (negative once it has passed)."""
    zone = ZoneInfo(event.timezone)
    return (event.starts_at.astimezone(zone).date() - timezone.now().astimezone(zone).date()).days


class DashboardView(EventScopedMixin, APIView):
    def get(self, request, event_id):
        event = self.event
        guests = Guest.objects.filter(event=event)
        by_status = dict(guests.values_list("rsvp_status").annotate(n=Count("id")))
        invitations = Invitation.objects.filter(event=event)

        plan = seating.current_plan(event)
        if plan:
            numbers = seating.plan_stats(plan)
            seat_info = {
                "plan": seating.plan_summary(plan),
                "confirmed": numbers["confirmed"],
                "seated": numbers["seated"],
                "unseated": numbers["confirmed"] - numbers["seated"],
                "over_capacity": numbers["over_capacity"],
            }
        else:
            seat_info = {"plan": None, "confirmed": by_status.get(Rsvp.ATTENDING, 0), "seated": 0, "unseated": 0, "over_capacity": 0}

        unsent = adult_guests(event).filter(Q(invitation__isnull=True) | Q(invitation__sent_at__isnull=True)).count()
        failed = leaf_messages(event).filter(status=WhatsAppMessage.Status.FAILED).count()
        attention = [
            {"key": "failed_messages", "count": failed},
            {"key": "over_capacity", "count": seat_info["over_capacity"]},
            {"key": "unseated_confirmed", "count": seat_info["unseated"]},
            {"key": "unsent_invitations", "count": unsent},
        ]

        recent = AuditLog.objects.filter(event=event).select_related("actor_user").order_by("-created_at", "-id")[:RECENT_ACTIVITY]
        return Response(
            {
                "days_until": _days_until(event),
                "guests": {
                    "total": guests.count(),
                    "children": guests.filter(age__lt=CHILD_AGE_LIMIT).count(),
                    "attending": by_status.get(Rsvp.ATTENDING, 0),
                    "pending": by_status.get(Rsvp.PENDING, 0),
                    "not_attending": by_status.get(Rsvp.NOT_ATTENDING, 0),
                    "cancelled": by_status.get(Rsvp.CANCELLED, 0),
                },
                "invitations": {
                    "sent": invitations.filter(sent_at__isnull=False).count(),
                    "viewed": invitations.filter(viewed_at__isnull=False).count(),
                    "unsent_adults": unsent,
                },
                "sides": _sides(event),
                "seating": seat_info,
                "attention": [a for a in attention if a["count"] > 0],
                "activity": AuditLogSerializer(recent, many=True).data,
            }
        )
