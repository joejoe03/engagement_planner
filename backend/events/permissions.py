from rest_framework.exceptions import NotFound
from rest_framework.permissions import SAFE_METHODS, BasePermission, IsAuthenticated

from .models import EventMember

ROLE_RANK = {
    EventMember.Role.VIEWER: 1,
    EventMember.Role.EDITOR: 2,
    EventMember.Role.OWNER: 3,
}


class IsOwnerOrReadOnly(BasePermission):
    """Any member may read an event. Only an Owner may change or delete it."""

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return True
        return obj.role == EventMember.Role.OWNER


class HasEventRole(BasePermission):
    """For views nested under /events/{event_id}/.

    The view says which role it needs: `read_role` for GET/HEAD/OPTIONS,
    `write_role` for everything else.
    """

    def has_permission(self, request, view):
        membership = view.get_membership()
        needed = view.read_role if request.method in SAFE_METHODS else view.write_role
        return ROLE_RANK[membership.role] >= ROLE_RANK[needed]


class EventScopedMixin:
    """Add this to any view whose URL contains {event_id}.

    A user who is not a member gets 404 event_not_found (never 403), so nobody
    can learn which events exist. A member with too low a role gets 403.
    """

    permission_classes = [IsAuthenticated, HasEventRole]
    read_role = EventMember.Role.VIEWER
    write_role = EventMember.Role.EDITOR

    def get_membership(self):
        if not hasattr(self, "_membership"):
            try:
                self._membership = EventMember.objects.select_related("event").get(
                    event_id=self.kwargs["event_id"], user=self.request.user
                )
            except EventMember.DoesNotExist:
                raise NotFound("Event not found.", code="event_not_found")
        return self._membership

    @property
    def event(self):
        return self.get_membership().event
