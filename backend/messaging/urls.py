from django.urls import path

from .views import (
    MessageListView,
    MessageRetryFailedView,
    MessageSendUnsentView,
    MessageSummaryView,
)

# Mounted under /api/v1/events/ (see config/urls.py). The session endpoint lives in session_urls.py.
urlpatterns = [
    path("<uuid:event_id>/messages/", MessageListView.as_view()),
    path("<uuid:event_id>/messages/summary/", MessageSummaryView.as_view()),
    path("<uuid:event_id>/messages/send/", MessageSendUnsentView.as_view()),
    path("<uuid:event_id>/messages/retry-failed/", MessageRetryFailedView.as_view()),
]
