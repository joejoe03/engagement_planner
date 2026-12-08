from rest_framework import status
from rest_framework.exceptions import APIException


class PlanLocked(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "This plan is not a draft any more. Reopen it to make changes."
    default_code = "plan_locked"


class TableFull(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "That table is full."
    default_code = "table_full"


class GuestNotConfirmed(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "Only guests who have accepted can be seated."
    default_code = "guest_not_confirmed"


class AnotherPlanApproved(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "Another plan is already approved. Reopen it first."
    default_code = "another_plan_approved"


class InvalidPlanState(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "That is not possible for a plan in its current state."
    default_code = "invalid_plan_state"


class OverCapacity(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "A table has more guests than seats."
    default_code = "over_capacity"
