from django.db.models import Count, Q
from django.http import Http404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.filters import SearchFilter
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from audit.services import record
from events.permissions import EventScopedMixin
from invitations.exceptions import InvitationRevoked
from invitations.models import Invitation

from . import crypto, wasender
from .exceptions import AlreadyQueued, SenderNotConnected, WhatsAppUnavailable
from .models import WhatsAppMessage, WhatsAppSession
from .serializers import ConnectSerializer, MessageSerializer, SendInvitationSerializer, SessionSerializer
from .services import is_connected, leaf_messages, queue_message, queue_unsent


class MessageListView(EventScopedMixin, ListAPIView):
    """GET /events/{event_id}/messages/   ?search=<guest name>  ?status=QUEUED|SENT|DELIVERED|FAILED
    POST /events/{event_id}/messages/     {"invitation_id": "..."}  : send (or resend) one invitation
    """

    serializer_class = MessageSerializer
    filter_backends = [SearchFilter]
    search_fields = ["invitation__guest__name"]

    def get_queryset(self):
        queryset = WhatsAppMessage.objects.filter(event_id=self.kwargs["event_id"]).select_related(
            "invitation__guest", "sender_user"
        )
        status = self.request.query_params.get("status")
        if status:
            if status not in WhatsAppMessage.Status.values:
                raise serializers.ValidationError({"status": [f"Must be one of: {', '.join(WhatsAppMessage.Status.values)}."]})
            queryset = queryset.filter(status=status)
        return queryset.order_by("-queued_at", "-id")

    def post(self, request, event_id):
        data = SendInvitationSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            invitation = Invitation.objects.select_related("guest", "event", "sender_user").get(
                pk=data.validated_data["invitation_id"], event=self.event
            )
        except Invitation.DoesNotExist:
            raise Http404
        message = queue_message(invitation)
        record(self.event, "whatsapp.queued", actor=request.user, target_label=invitation.guest.name,
               detail="Invitation queued again" if message.resend_of_id else "Invitation queued")
        return Response(MessageSerializer(message).data, status=201)


class MessageSendUnsentView(EventScopedMixin, APIView):
    """POST /events/{event_id}/messages/send/ : links for everyone who has none, then queue what was never sent."""

    def post(self, request, event_id):
        queued, skipped = queue_unsent(self.event)
        if queued:
            record(self.event, "whatsapp.queued", actor=request.user, target_label=f"{queued} guest{'s' if queued != 1 else ''}",
                   detail=f"Queued {queued} invitation{'s' if queued != 1 else ''} for WhatsApp")
        return Response({"queued": queued, "skipped": skipped}, status=201 if queued else 200)


class MessageRetryFailedView(EventScopedMixin, APIView):
    """POST /events/{event_id}/messages/retry-failed/ : queue a fresh attempt for every failed message."""

    def post(self, request, event_id):
        failed = leaf_messages(self.event).filter(status=WhatsAppMessage.Status.FAILED).select_related(
            "invitation", "invitation__guest", "invitation__event", "invitation__sender_user"
        )
        queued, skipped = 0, []
        for message in failed:
            try:
                queue_message(message.invitation)
                queued += 1
            except (SenderNotConnected, InvitationRevoked) as exc:
                skipped.append(
                    {
                        "guest_id": str(message.invitation.guest_id),
                        "guest_name": message.invitation.guest.name,
                        "reason": exc.default_code,
                    }
                )
            except AlreadyQueued:
                pass
        if queued:
            record(self.event, "whatsapp.queued", actor=request.user, target_label=f"{queued} guest{'s' if queued != 1 else ''}",
                   detail=f"Queued {queued} failed message{'s' if queued != 1 else ''} again")
        return Response({"queued": queued, "skipped": skipped}, status=201 if queued else 200)


class MessageSummaryView(EventScopedMixin, APIView):
    """GET /events/{event_id}/messages/summary/ : numbers for the tiles, and who can send."""

    def get(self, request, event_id):
        counts = leaf_messages(self.event).aggregate(
            total=Count("id"),
            **{
                s.lower(): Count("id", filter=Q(status=s))
                for s in WhatsAppMessage.Status.values
            },
        )
        senders = []
        for member in self.event.members.select_related("user").order_by("user__username"):
            if not (member.sends_for or member.is_default_sender):
                continue
            session = WhatsAppSession.objects.filter(user=member.user).first()
            senders.append(
                {
                    "user_id": str(member.user_id),
                    "name": member.user.full_name or member.user.username,
                    "sends_for": member.sends_for,
                    "is_default_sender": member.is_default_sender,
                    "connected": is_connected(session),
                }
            )
        return Response({**counts, "senders": senders})


class SessionView(APIView):
    """/whatsapp/session/ : the signed-in admin's own WhatsApp number (not tied to one event).

    GET     status of my number
    PUT     {"phone_number": "+44...", "api_key": "<WaSender session key>"} : connect (the key is checked first)
    DELETE  disconnect (the key is erased)
    """

    def get_throttles(self):
        if self.request.method == "PUT":
            self.throttle_scope = "whatsapp_connect"
            return [ScopedRateThrottle()]
        return []

    def get(self, request):
        session = WhatsAppSession.objects.filter(user=request.user).first()
        if session is None:
            return Response({"status": WhatsAppSession.Status.DISCONNECTED, "phone_number": "", "connected": False, "last_connected_at": None})
        return Response(SessionSerializer(session).data)

    def put(self, request):
        data = ConnectSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        api_key = data.validated_data["api_key"]
        try:
            state = wasender.get_status(api_key)
        except wasender.WaSenderUnreachable:
            raise WhatsAppUnavailable
        except wasender.WaSenderError as exc:
            raise serializers.ValidationError({"api_key": [str(exc)]})
        if state != "connected":
            raise serializers.ValidationError(
                {"api_key": [f"This WhatsApp session is not connected yet (status: {state}). Scan its QR code in WaSender first."]}
            )
        session, _ = WhatsAppSession.objects.get_or_create(user=request.user)
        session.phone_number = data.validated_data["phone_number"]
        session.api_key_encrypted = crypto.encrypt(api_key)
        session.status = WhatsAppSession.Status.CONNECTED
        session.last_connected_at = timezone.now()
        session.save()
        return Response(SessionSerializer(session).data)

    def delete(self, request):
        WhatsAppSession.objects.filter(user=request.user).update(
            api_key_encrypted="", status=WhatsAppSession.Status.DISCONNECTED
        )
        return Response(status=204)
