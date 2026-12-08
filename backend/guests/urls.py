from django.urls import path

from .views import (
    CategoryViewSet,
    GuestExportView,
    GuestImportView,
    GuestViewSet,
    HouseholdViewSet,
)

# Mounted under /api/v1/events/ (see config/urls.py).
category_list = CategoryViewSet.as_view({"get": "list", "post": "create"})
category_detail = CategoryViewSet.as_view({"patch": "partial_update", "delete": "destroy"})
household_list = HouseholdViewSet.as_view({"get": "list", "post": "create"})
household_detail = HouseholdViewSet.as_view({"get": "retrieve", "patch": "partial_update", "delete": "destroy"})
guest_list = GuestViewSet.as_view({"get": "list", "post": "create"})
guest_detail = GuestViewSet.as_view({"get": "retrieve", "patch": "partial_update", "delete": "destroy"})

urlpatterns = [
    path("<uuid:event_id>/categories/", category_list),
    path("<uuid:event_id>/categories/<uuid:pk>/", category_detail),
    path("<uuid:event_id>/households/", household_list),
    path("<uuid:event_id>/households/<uuid:pk>/", household_detail),
    # import/ and export/ are literal words, so they never clash with <uuid:pk>.
    path("<uuid:event_id>/guests/import/", GuestImportView.as_view()),
    path("<uuid:event_id>/guests/export/", GuestExportView.as_view()),
    path("<uuid:event_id>/guests/", guest_list),
    path("<uuid:event_id>/guests/<uuid:pk>/", guest_detail),
]
