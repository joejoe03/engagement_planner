from django.urls import path
from rest_framework.routers import SimpleRouter

from .dashboard import DashboardView
from .views import EventViewSet, MemberViewSet

# SimpleRouter (not DefaultRouter): DefaultRouter adds an API-root page at "/"
# which would clash with our list endpoint.
router = SimpleRouter()
router.register("", EventViewSet, basename="event")

# Nested routes, written by hand so {event_id} is explicit in the URL.
member_list = MemberViewSet.as_view({"get": "list", "post": "create"})
member_detail = MemberViewSet.as_view({"patch": "partial_update", "delete": "destroy"})

urlpatterns = [
    path("<uuid:event_id>/dashboard/", DashboardView.as_view()),
    path("<uuid:event_id>/members/", member_list),
    path("<uuid:event_id>/members/<uuid:pk>/", member_detail),
] + router.urls
