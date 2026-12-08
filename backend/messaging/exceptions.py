from rest_framework import status
from rest_framework.exceptions import APIException


class SenderNotConnected(APIException):
    status_code = status.HTTP_400_BAD_REQUEST
    default_detail = "The sender has not connected their WhatsApp number."
    default_code = "sender_not_connected"


class AlreadyQueued(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "A message for this guest is already waiting to be sent."
    default_code = "already_queued"


class WhatsAppUnavailable(APIException):
    status_code = status.HTTP_502_BAD_GATEWAY
    default_detail = "Could not check the WhatsApp session. Try again in a moment."
    default_code = "whatsapp_unreachable"
