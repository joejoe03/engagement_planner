from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from audit.models import AuditLog
from audit.services import record
from events.models import EventMember

from . import lockout
from .models import User
from .serializers import LoginSerializer, MembershipSerializer, UserSerializer


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CsrfView(APIView):
    """GET /auth/csrf/ - only exists to make Django set the csrftoken cookie."""

    permission_classes = [AllowAny]

    def get(self, request):
        return Response(status=status.HTTP_204_NO_CONTENT)


def _locked_response(seconds: int) -> Response:
    minutes = max(1, -(-seconds // 60))  # round up, so "try again in 1 minute" is never too early
    return Response(
        {
            "code": "account_locked",
            "detail": f"Too many failed sign-in attempts. Try again in {minutes} minute{'' if minutes == 1 else 's'}.",
            "retry_after": seconds,
        },
        status=status.HTTP_429_TOO_MANY_REQUESTS,
        headers={"Retry-After": str(seconds)},
    )


def _log_security(user, action: str, detail: str, kind) -> None:
    """Show a sign-in event in the audit log of every event this admin belongs to."""
    for event_id in EventMember.objects.filter(user=user).values_list("event_id", flat=True):
        record(
            event_id,
            action,
            actor=user if kind == AuditLog.ActorKind.USER else None,
            kind=kind,
            target_label=user.full_name or user.username,
            detail=detail,
        )


class LoginView(APIView):
    """POST /auth/login/ - checks the credentials and starts a session.

    Five wrong passwords for one username within 15 minutes lock it for 15 minutes (429,
    code "account_locked"). The answer is the same whether or not the username exists.
    """

    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        username = serializer.validated_data["username"]

        remaining = lockout.seconds_locked(username)
        if remaining:  # locked: do not even look at the password
            return _locked_response(remaining)

        user = authenticate(request, username=username, password=serializer.validated_data["password"])
        if user is None:
            remaining = lockout.record_failure(username)
            if remaining:  # this was the failure that locked it
                locked = User.objects.filter(username__iexact=username, is_active=True).first()
                if locked:
                    _log_security(
                        locked,
                        "security.account_locked",
                        f"Sign-in locked for {settings.LOGIN_LOCKOUT_MINUTES} minutes after "
                        f"{settings.LOGIN_MAX_FAILURES} wrong passwords",
                        AuditLog.ActorKind.SYSTEM,
                    )
                return _locked_response(remaining)
            return Response(
                {"code": "invalid_credentials", "detail": "Wrong username or password."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        lockout.clear(username)
        login(request, user)  # creates the session and sets the sessionid cookie
        _log_security(user, "security.signed_in", "Signed in", AuditLog.ActorKind.USER)
        return Response({"user": UserSerializer(user).data})


class LogoutView(APIView):
    """POST /auth/logout/ - ends the session."""

    def post(self, request):
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    """GET /auth/me/ - the signed-in user and the events they belong to."""

    def get(self, request):
        memberships = EventMember.objects.filter(user=request.user).select_related("event")
        return Response(
            {
                "user": UserSerializer(request.user).data,
                "events": MembershipSerializer(memberships, many=True).data,
            }
        )
