from django.db.models import Count, Q
from django.http import Http404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.filters import SearchFilter
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.views import APIView

from audit.services import record
from events.permissions import EventScopedMixin

from .exceptions import InvitationRevoked
from .models import Invitation
from .serializers import InvitationSerializer
from .services import adult_guests, create_missing_invitations, invitation_url


class InvitationListView(EventScopedMixin, ListAPIView):
    """GET /events/{event_id}/invitations/   ?search=<guest name>  ?status=CREATED|SENT|VIEWED|REVOKED"""

    serializer_class = InvitationSerializer
    filter_backends = [SearchFilter]
    search_fields = ["guest__name"]

    def get_queryset(self):
        queryset = Invitation.objects.filter(event_id=self.kwargs["event_id"]).select_related("guest", "sender_user")
        status = self.request.query_params.get("status")
        if status:
            if status not in Invitation.Status.values:
                raise serializers.ValidationError({"status": [f"Must be one of: {', '.join(Invitation.Status.values)}."]})
            queryset = queryset.filter(status=status)
        return queryset.order_by("guest__name", "id")


class InvitationSummaryView(EventScopedMixin, APIView):
    """GET /events/{event_id}/invitations/summary/ : the numbers for the stat tiles."""

    def get(self, request, event_id):
        counts = Invitation.objects.filter(event=self.event).aggregate(
            total=Count("id"),
            active=Count("id", filter=~Q(status=Invitation.Status.REVOKED)),
            sent=Count("id", filter=Q(sent_at__isnull=False)),
            viewed=Count("id", filter=Q(viewed_at__isnull=False)),
            revoked=Count("id", filter=Q(status=Invitation.Status.REVOKED)),
        )
        with_link = Invitation.objects.filter(event=self.event).values("guest_id")
        counts["missing"] = adult_guests(self.event).exclude(pk__in=with_link).count()
        return Response(counts)


class InvitationGenerateView(EventScopedMixin, APIView):
    """POST /events/{event_id}/invitations/generate/ : a link for every adult guest that has none."""

    def post(self, request, event_id):
        created, no_sender = create_missing_invitations(self.event)
        if created:
            record(self.event, "invitation.created", actor=request.user, target_label=f"{created} guest{'s' if created != 1 else ''}",
                   detail=f"Created {created} invitation link{'s' if created != 1 else ''}")
        return Response(
            {
                "created": created,
                "skipped": [{"guest_id": str(g.id), "guest_name": g.name, "reason": "no_sender"} for g in no_sender],
            },
            status=201 if created else 200,
        )


class InvitationDetailMixin(EventScopedMixin):
    def get_invitation(self, pk):
        try:
            return Invitation.objects.select_related("guest", "sender_user").get(pk=pk, event_id=self.kwargs["event_id"])
        except Invitation.DoesNotExist:
            raise Http404


class InvitationLinkView(InvitationDetailMixin, APIView):
    """GET .../invitations/{id}/link/ : the full personal link, for copying."""

    def get(self, request, event_id, pk):
        invitation = self.get_invitation(pk)
        if invitation.status == Invitation.Status.REVOKED:
            raise InvitationRevoked
        response = Response({"url": invitation_url(invitation)})
        response["Cache-Control"] = "no-store"
        return response


class InvitationRegenerateView(InvitationDetailMixin, APIView):
    """POST .../invitations/{id}/regenerate/ : a new link. The old one stops working (also un-revokes)."""

    def post(self, request, event_id, pk):
        invitation = self.get_invitation(pk)
        invitation.rotate_token()
        invitation.save(update_fields=["token_version", "token_hash", "status", "sent_at", "viewed_at"])
        record(self.event, "invitation.regenerated", actor=request.user, target_label=invitation.guest.name,
               detail="Link regenerated. The old link no longer works.")
        return Response(InvitationSerializer(invitation).data)


class InvitationRevokeView(InvitationDetailMixin, APIView):
    """POST .../invitations/{id}/revoke/ : the link stops working straight away."""

    def post(self, request, event_id, pk):
        invitation = self.get_invitation(pk)
        invitation.status = Invitation.Status.REVOKED
        invitation.save(update_fields=["status"])
        record(self.event, "invitation.revoked", actor=request.user, target_label=invitation.guest.name,
               detail="Link revoked. It stops working straight away.")
        return Response(InvitationSerializer(invitation).data)
