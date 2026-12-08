from django.contrib.auth import authenticate, login, logout
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from events.models import EventMember

from .serializers import LoginSerializer, MembershipSerializer, UserSerializer


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CsrfView(APIView):
    """GET /auth/csrf/ - only exists to make Django set the csrftoken cookie."""

    permission_classes = [AllowAny]

    def get(self, request):
        return Response(status=status.HTTP_204_NO_CONTENT)


class LoginView(APIView):
    """POST /auth/login/ - checks the credentials and starts a session."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        user = authenticate(
            request,
            username=serializer.validated_data["username"],
            password=serializer.validated_data["password"],
        )
        if user is None:
            return Response(
                {"code": "invalid_credentials", "detail": "Wrong username or password."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        login(request, user)  # creates the session and sets the sessionid cookie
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
