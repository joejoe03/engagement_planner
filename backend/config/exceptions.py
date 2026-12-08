from rest_framework.exceptions import ValidationError
from rest_framework.views import exception_handler


def api_exception_handler(exc, context):
    """Make every error look like {"code", "detail", "fields"?}."""
    response = exception_handler(exc, context)  # DRF's own handler builds the response
    if response is None:  # an unexpected crash: let Django return a 500
        return None

    if isinstance(exc, ValidationError):
        fields = response.data
        if isinstance(fields, list):  # errors raised without a field name
            fields = {"non_field_errors": fields}
        response.data = {"code": "validation_error", "detail": "Invalid input.", "fields": fields}
    else:
        codes = exc.get_codes()
        response.data = {
            "code": codes if isinstance(codes, str) else "error",
            "detail": str(exc.detail),
        }
    return response
