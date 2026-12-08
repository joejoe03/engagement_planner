from django.db import transaction
from django.db.models import OuterRef, Subquery
from django.http import Http404
from rest_framework import status, viewsets
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .exceptions import LastOwner
from .models import Event, EventMember
from .permissions import EventScopedMixin, IsOwnerOrReadOnly
from .serializers import EventSerializer, MemberSerializer


class EventViewSet(viewsets.ModelViewSet):
    serializer_class = EventSerializer
    permission_classes = [IsAuthenticated, IsOwnerOrReadOnly]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]  # no PUT

    def get_queryset(self):
        user = self.request.user
        my_role = EventMember.objects.filter(event=OuterRef("pk"), user=user).values("role")[:1]
        return (
            Event.objects.filter(members__user=user)  # only events I belong to
            .annotate(role=Subquery(my_role))  # my role in each one
            .order_by("starts_at")
        )

    def get_object(self):
        # A non-member gets 404 (not 403), so nobody can learn which events exist.
        try:
            return super().get_object()
        except Http404:
            raise NotFound("Event not found.", code="event_not_found")

    @transaction.atomic
    def perform_create(self, serializer):
        # The creator becomes the Owner. Atomic: never an event without an owner.
        event = serializer.save(created_by=self.request.user)
        EventMember.objects.create(user=self.request.user, event=event, role=EventMember.Role.OWNER)


class MemberViewSet(EventScopedMixin, viewsets.ModelViewSet):
    """/events/{event_id}/members/ - any member can read, only an Owner can change."""

    serializer_class = MemberSerializer
    write_role = EventMember.Role.OWNER
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        # Filtering by the event in the URL means a member id from another event is a 404.
        return EventMember.objects.filter(event_id=self.kwargs["event_id"]).select_related("user").order_by(
            "user__username"
        )

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["event"] = self.event
        return context

    def _would_remove_last_owner(self, member, new_role=None):
        """True if `member` is an owner and is the only one, and is being demoted or removed."""
        if member.role != EventMember.Role.OWNER or new_role == EventMember.Role.OWNER:
            return False
        owners = EventMember.objects.select_for_update().filter(
            event_id=member.event_id, role=EventMember.Role.OWNER
        )
        return owners.count() <= 1

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        return super().create(request, *args, **kwargs)

    @transaction.atomic
    def partial_update(self, request, *args, **kwargs):
        member = self.get_object()
        if "role" in request.data and self._would_remove_last_owner(member, request.data["role"]):
            raise LastOwner()
        return super().partial_update(request, *args, **kwargs)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        member = self.get_object()
        if self._would_remove_last_owner(member):
            raise LastOwner()
        member.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
