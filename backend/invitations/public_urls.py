from django.urls import path

from .public import InvitationView, RsvpView

# Mounted under /api/v1/invite/. <slug:...> only matches letters, digits, "-" and "_".
urlpatterns = [
    path("<slug:token>/", InvitationView.as_view()),
    path("<slug:token>/rsvp/", RsvpView.as_view()),
]
