import re

from django.core.exceptions import ValidationError

# International format (E.164): "+" then 7 to 15 digits, e.g. +447700900123.
# WhatsApp needs this format, and it also means a phone value can never contain
# characters that spreadsheets treat as formulas.
PHONE_PATTERN = re.compile(r"^\+[1-9]\d{6,14}$")


def normalize_phone(value: str) -> str:
    """Drop the separators people type: '+44 (7700) 900-123' -> '+447700900123'."""
    return re.sub(r"[\s\-().]", "", value.strip())


def validate_phone(value: str) -> None:
    if value and not PHONE_PATTERN.fullmatch(value):
        raise ValidationError("Enter the number in international format, for example +447700900123.")
