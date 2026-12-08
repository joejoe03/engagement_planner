"""Temporary lockout after repeated wrong passwords.

After LOGIN_MAX_FAILURES wrong passwords for one username within LOGIN_LOCKOUT_MINUTES, that
username cannot sign in until LOGIN_LOCKOUT_MINUTES after the last of those failures. While
locked, further attempts are refused without checking the password and are not counted, so
hammering the form does not extend the lock. A correct sign-in clears the count.
"""

from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from .models import FailedLogin


def _key(username: str) -> str:
    return username.strip().lower()[:150]


def _window() -> timedelta:
    return timedelta(minutes=settings.LOGIN_LOCKOUT_MINUTES)


def seconds_locked(username: str) -> int:
    """How many more seconds this username is locked for (0 = not locked)."""
    now = timezone.now()
    recent = list(
        FailedLogin.objects.filter(username=_key(username), created_at__gt=now - _window())
        .order_by("-created_at")
        .values_list("created_at", flat=True)[: settings.LOGIN_MAX_FAILURES]
    )
    if len(recent) < settings.LOGIN_MAX_FAILURES:
        return 0
    # Locked until the window after the newest failure has passed.
    remaining = (recent[0] + _window() - now).total_seconds()
    return max(0, int(remaining) + 1)


def record_failure(username: str) -> int:
    """Count one wrong password. Returns the lock time in seconds if this one locked the account."""
    now = timezone.now()
    FailedLogin.objects.filter(created_at__lte=now - _window()).delete()  # keeps the table tiny
    FailedLogin.objects.create(username=_key(username))
    return seconds_locked(username)


def clear(username: str) -> None:
    FailedLogin.objects.filter(username=_key(username)).delete()
