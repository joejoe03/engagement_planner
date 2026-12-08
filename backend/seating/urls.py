from django.urls import path

from .views import (
    PlanApproveView,
    PlanDetailView,
    PlanExportView,
    PlanListView,
    PlanReopenView,
    PlanSeatsView,
    PlanSubmitView,
    TableViewSet,
)

# Mounted under /api/v1/events/ (see config/urls.py).
table_list = TableViewSet.as_view({"get": "list", "post": "create"})
table_detail = TableViewSet.as_view({"patch": "partial_update", "delete": "destroy"})

urlpatterns = [
    path("<uuid:event_id>/seating/tables/", table_list),
    path("<uuid:event_id>/seating/tables/<uuid:pk>/", table_detail),
    path("<uuid:event_id>/seating/plans/", PlanListView.as_view()),
    path("<uuid:event_id>/seating/plans/<uuid:pk>/", PlanDetailView.as_view()),
    path("<uuid:event_id>/seating/plans/<uuid:pk>/seats/", PlanSeatsView.as_view()),
    path("<uuid:event_id>/seating/plans/<uuid:pk>/submit/", PlanSubmitView.as_view()),
    path("<uuid:event_id>/seating/plans/<uuid:pk>/approve/", PlanApproveView.as_view()),
    path("<uuid:event_id>/seating/plans/<uuid:pk>/reopen/", PlanReopenView.as_view()),
    path("<uuid:event_id>/seating/plans/<uuid:pk>/export/", PlanExportView.as_view()),
]
