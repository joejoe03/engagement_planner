"""What a guest sees and does through their personal link. No login: the token is the key.

Rules:
  * Opening the link never changes an answer. It only records that the link was viewed.
  * A guest answers for themselves. A household's representative also answers for its children.
  * Answers can change until the event starts (the event's start is an exact moment, so the
    timezone is already accounted for), after which everything is locked.
  * An unknown, revoked or expired link is always the same 404, so links can't be probed.
"""

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import NotFound
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from audit.models import AuditLog
from audit.services import record
from guests.models import Guest
from seating.services import release_seats

from .exceptions import CannotAnswerFor, EventStarted, InvalidTransition
from .models import Invitation, RsvpResponse
from .tokens import hash_token

ANSWERS = [Guest.RsvpStatus.ATTENDING, Guest.RsvpStatus.NOT_ATTENDING, Guest.RsvpStatus.CANCELLED]


class InviteRateThrottle(AnonRateThrottle):
    """Per IP address. Tokens are unguessable, this just stops hammering."""

    scope = "invite"


def _invalid_link():
    return NotFound("This invitation link is not valid.", code="invitation_not_found")


def find_invitation(token: str) -> Invitation:
    invitation = (
        Invitation.objects.select_related("event", "guest", "guest__household")
        .filter(token_hash=hash_token(token))
        .first()
    )
    if invitation is None or invitation.status == Invitation.Status.REVOKED:
        raise _invalid_link()
    if invitation.expires_at and invitation.expires_at <= timezone.now():
        raise _invalid_link()
    return invitation


def answerable_guests(invitation: Invitation):
    """Everyone this link may answer for: the invited guest, plus the children of a household they represent."""
    guest = invitation.guest
    people = {guest.id: guest}
    household = guest.household
    if household and household.representative_id == guest.id:
        for member in household.guests.all():
            if member.is_child:
                people[member.id] = member
    return people


def event_started(invitation: Invitation) -> bool:
    return timezone.now() >= invitation.event.starts_at


def build_payload(invitation: Invitation) -> dict:
    event, guest = invitation.event, invitation.guest
    locked = event_started(invitation)
    answerable = answerable_guests(invitation)
    household = guest.household
    members = []
    if household:
        for member in household.guests.order_by("name", "id"):
            members.append(
                {
                    "id": str(member.id),
                    "name": member.name,
                    "age": member.age,
                    "is_child": member.is_child,
                    "rsvp_status": member.rsvp_status,
                    "is_me": member.id == guest.id,
                    "can_answer": (not locked) and member.id in answerable,
                }
            )
    return {
        "event": {
            "name": event.name,
            "starts_at": event.starts_at,
            "venue": event.venue,
            "timezone": event.timezone,
        },
        "guest": {"id": str(guest.id), "name": guest.name},
        "rsvp_status": guest.rsvp_status,
        "locked": locked,
        "household": {"name": household.name, "members": members} if household else None,
    }


class PublicView(APIView):
    authentication_classes = []  # no session, so no cookie to forge: the token is the credential
    permission_classes = [AllowAny]
    throttle_classes = [InviteRateThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        response["Referrer-Policy"] = "no-referrer"
        return response


class InvitationView(PublicView):
    """GET /invite/{token}/"""

    def get(self, request, token):
        invitation = find_invitation(token)
        if invitation.status in (Invitation.Status.CREATED, Invitation.Status.SENT):
            invitation.status = Invitation.Status.VIEWED
            invitation.viewed_at = timezone.now()
            invitation.save(update_fields=["status", "viewed_at"])
        return Response(build_payload(invitation))


class RsvpInputSerializer(serializers.Serializer):
    guest_id = serializers.UUIDField(required=False)
    status = serializers.ChoiceField(choices=ANSWERS)


class RsvpView(PublicView):
    """POST /invite/{token}/rsvp/   {"status": "ATTENDING", "guest_id": "<optional child id>"}"""

    def post(self, request, token):
        invitation = find_invitation(token)
        data = RsvpInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        new_status = data.validated_data["status"]

        if event_started(invitation):
            raise EventStarted
        target_id = data.validated_data.get("guest_id", invitation.guest_id)
        if target_id not in answerable_guests(invitation):
            raise CannotAnswerFor

        with transaction.atomic():
            guest = Guest.objects.select_for_update().get(pk=target_id)
            old_status = guest.rsvp_status
            if old_status != new_status:
                # Cancelling only makes sense for someone who said yes.
                if new_status == Guest.RsvpStatus.CANCELLED and guest.rsvp_status != Guest.RsvpStatus.ATTENDING:
                    raise InvalidTransition("Only an attending guest can cancel.")
                guest.rsvp_status = new_status
                guest.save(update_fields=["rsvp_status"])
                RsvpResponse.objects.create(guest=guest, status=new_status)
                detail = f"Status changed from {old_status} to {new_status}"
                if guest.id != invitation.guest_id:
                    detail += f" (answered by {invitation.guest.name})"
                record(invitation.event, "rsvp.changed", kind=AuditLog.ActorKind.GUEST, target_label=guest.name, detail=detail)
                if new_status != Guest.RsvpStatus.ATTENDING:
                    release_seats(guest)  # a seat is only for someone who is coming (logged after the answer that caused it)

        invitation.guest.refresh_from_db()
        return Response(build_payload(invitation))
