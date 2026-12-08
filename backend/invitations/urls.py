from django.urls import path

from .views import (
    InvitationGenerateView,
    InvitationLinkView,
    InvitationListView,
    InvitationRegenerateView,
    InvitationRevokeView,
    InvitationSummaryView,
)

# Mounted under /api/v1/events/ (see config/urls.py).
urlpatterns = [
    path("<uuid:event_id>/invitations/", InvitationListView.as_view()),
    path("<uuid:event_id>/invitations/summary/", InvitationSummaryView.as_view()),
    path("<uuid:event_id>/invitations/generate/", InvitationGenerateView.as_view()),
    path("<uuid:event_id>/invitations/<uuid:pk>/link/", InvitationLinkView.as_view()),
    path("<uuid:event_id>/invitations/<uuid:pk>/regenerate/", InvitationRegenerateView.as_view()),
    path("<uuid:event_id>/invitations/<uuid:pk>/revoke/", InvitationRevokeView.as_view()),
]
