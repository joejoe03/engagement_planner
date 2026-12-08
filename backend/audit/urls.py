from django.urls import path

from .views import AuditLogExportView, AuditLogListView

# Mounted under /api/v1/events/ (see config/urls.py).
urlpatterns = [
    path("<uuid:event_id>/audit/", AuditLogListView.as_view()),
    path("<uuid:event_id>/audit/export/", AuditLogExportView.as_view()),
]
