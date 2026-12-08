"""Putting messages in the queue. The queue is the whatsappmessage table (status QUEUED):
`manage.py send_messages` takes them out again, one at a time, at the allowed pace."""

from zoneinfo import ZoneInfo

from invitations.exceptions import InvitationRevoked
from invitations.models import Invitation
from invitations.services import create_missing_invitations, invitation_url

from .exceptions import AlreadyQueued, SenderNotConnected
from .models import WhatsAppMessage, WhatsAppSession


def sender_session(user):
    return WhatsAppSession.objects.filter(user=user).first()


def is_connected(session) -> bool:
    return bool(session and session.status == WhatsAppSession.Status.CONNECTED and session.api_key_encrypted)


def build_text(invitation: Invitation) -> str:
    """The WhatsApp text. Built when it is sent, so a regenerated link is always the current one."""
    event = invitation.event
    start = event.starts_at.astimezone(ZoneInfo(event.timezone))
    when = f"{start:%A} {start.day} {start:%B %Y} at {start:%H:%M}"
    where = f", {event.venue}" if event.venue else ""
    return (
        f"Hello {invitation.guest.name}, you are invited to {event.name} on {when}{where}.\n\n"
        f"Tap the link to see your personal invitation and reply:\n{invitation_url(invitation)}"
    )


def leaf_messages(event):
    """The latest attempt of each invitation (a resend replaces the one before it)."""
    return WhatsAppMessage.objects.filter(event=event, resends__isnull=True)


def queue_message(invitation: Invitation) -> WhatsAppMessage:
    """Queue one invitation. Raises if it can't be sent (the caller turns that into an API error)."""
    if invitation.status == Invitation.Status.REVOKED:
        raise InvitationRevoked
    session = sender_session(invitation.sender_user)
    if not is_connected(session):
        name = invitation.sender_user.full_name or invitation.sender_user.username
        raise SenderNotConnected(f"{name} has not connected a WhatsApp number yet.")
    if invitation.messages.filter(status=WhatsAppMessage.Status.QUEUED).exists():
        raise AlreadyQueued
    previous = invitation.messages.filter(resends__isnull=True).order_by("-queued_at").first()
    return WhatsAppMessage.objects.create(
        event=invitation.event,
        invitation=invitation,
        session=session,
        sender_user=invitation.sender_user,
        resend_of=previous,
    )


def queue_unsent(event):
    """Make the missing links, then queue every invitation that was never sent. Returns (queued, skipped)."""
    _, no_sender = create_missing_invitations(event)
    skipped = [{"guest_id": str(g.id), "guest_name": g.name, "reason": "no_sender"} for g in no_sender]
    queued = 0
    invitations = (
        Invitation.objects.filter(event=event, status=Invitation.Status.CREATED, messages__isnull=True)
        .select_related("guest", "event", "sender_user")
        .order_by("guest__name", "id")
    )
    for invitation in invitations:
        try:
            queue_message(invitation)
            queued += 1
        except SenderNotConnected:
            skipped.append(
                {"guest_id": str(invitation.guest_id), "guest_name": invitation.guest.name, "reason": "sender_not_connected"}
            )
    return queued, skipped
