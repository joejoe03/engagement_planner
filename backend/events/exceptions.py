from rest_framework import status
from rest_framework.exceptions import APIException


class LastOwner(APIException):
    """409: the action would leave an event without any owner."""

    status_code = status.HTTP_409_CONFLICT
    default_detail = "An event needs at least one owner."
    default_code = "last_owner"
