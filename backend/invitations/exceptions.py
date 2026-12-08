from rest_framework import status
from rest_framework.exceptions import APIException


class InvitationRevoked(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "This link is revoked. Regenerate it first."
    default_code = "invitation_revoked"


class EventStarted(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "The event has started, so responses can no longer be changed."
    default_code = "event_started"


class InvalidTransition(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "That answer is not possible right now."
    default_code = "invalid_transition"


class CannotAnswerFor(APIException):
    status_code = status.HTTP_403_FORBIDDEN
    default_detail = "You can't answer for this person."
    default_code = "not_allowed"
