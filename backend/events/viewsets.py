from rest_framework import viewsets

from .permissions import EventScopedMixin


class EventScopedModelViewSet(EventScopedMixin, viewsets.ModelViewSet):
    """Base for every list/detail resource nested under /events/{event_id}/.

    Gives you: membership + role check (EventScopedMixin), PATCH instead of PUT,
    and `self.event` inside serializers via the context.
    Subclasses set `serializer_class`, override get_queryset() so it filters by
    event_id (that is what turns another event's ids into 404s), and may set
    `write_role` (default: Editor).
    """

    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["event"] = self.event
        return context
