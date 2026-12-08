"""Business rules for invitations, kept out of the views so they are easy to test."""

from django.conf import settings
from django.db.models import Q

from events.models import EventMember
from guests.models import CHILD_AGE_LIMIT, Guest

from .models import Invitation


def invitation_url(invitation: Invitation) -> str:
    return f"{settings.PUBLIC_BASE_URL}/invite/{invitation.token}"


def adult_guests(event):
    """Children share their parent's link, so only adults get an invitation of their own."""
    return Guest.objects.filter(event=event).filter(Q(age__isnull=True) | Q(age__gte=CHILD_AGE_LIMIT))


def resolve_sender(members, guest):
    """Which admin's WhatsApp number sends this guest's invitation.

    The bride's guests are sent by the member who sends for the bride, the groom's by the
    groom's member. Everyone else (and any side nobody covers) goes through the default sender.
    """
    side = {Guest.Affiliation.BRIDE: EventMember.Side.BRIDE, Guest.Affiliation.GROOM: EventMember.Side.GROOM}.get(
        guest.affiliation
    )
    if side:
        for member in members:
            if member.sends_for == side:
                return member.user
    for member in members:
        if member.is_default_sender:
            return member.user
    return None


def create_missing_invitations(event):
    """Create a link for every adult guest that has none. Returns (created_count, guests_without_sender)."""
    members = list(event.members.select_related("user"))
    existing = set(Invitation.objects.filter(event=event).values_list("guest_id", flat=True))
    created = 0
    no_sender = []
    for guest in adult_guests(event).exclude(pk__in=existing).order_by("name", "id"):
        sender = resolve_sender(members, guest)
        if sender is None:
            no_sender.append(guest)
            continue
        Invitation.objects.create(event=event, guest=guest, sender_user=sender)
        created += 1
    return created, no_sender
