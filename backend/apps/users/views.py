from django.conf import settings
from rest_framework import generics, status, viewsets
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from core.permissions import IsAdmin
from .models import User
from .serializers import CustomTokenObtainPairSerializer, UserCreateSerializer, UserSerializer

REFRESH_COOKIE_NAME = "gb_refresh"
REFRESH_COOKIE_PATH = "/api/v1/auth/"


def _set_refresh_cookie(response: Response, refresh_token: str) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        httponly=True,
        secure=not settings.DEBUG,
        samesite="Lax",
        path=REFRESH_COOKIE_PATH,
        max_age=7 * 24 * 60 * 60,
    )


class LoginView(TokenObtainPairView):
    """JWT login endpoint with brute-force rate limiting and HttpOnly refresh cookie."""

    serializer_class = CustomTokenObtainPairSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request, *args, **kwargs):
        response = super().post(request, *args, **kwargs)
        if response.status_code == status.HTTP_200_OK and isinstance(response.data, dict):
            refresh = response.data.pop("refresh", None)
            if refresh:
                _set_refresh_cookie(response, refresh)
        return response


class CookieTokenRefreshView(TokenRefreshView):
    """Refresh access token using the HttpOnly refresh cookie (or body fallback for API clients)."""

    def post(self, request, *args, **kwargs):
        data = request.data.copy() if hasattr(request.data, "copy") else dict(request.data or {})
        if not data.get("refresh") and REFRESH_COOKIE_NAME in request.COOKIES:
            data["refresh"] = request.COOKIES[REFRESH_COOKIE_NAME]
        serializer = self.get_serializer(data=data)
        serializer.is_valid(raise_exception=True)
        validated = dict(serializer.validated_data)
        new_refresh = validated.pop("refresh", None)
        response = Response(validated, status=status.HTTP_200_OK)
        if new_refresh:
            _set_refresh_cookie(response, new_refresh)
        return response


class LogoutView(APIView):
    """Clear the HttpOnly refresh cookie on logout."""

    permission_classes = [AllowAny]

    def post(self, request):
        response = Response({"detail": "Chiqildi."}, status=status.HTTP_200_OK)
        response.delete_cookie(REFRESH_COOKIE_NAME, path=REFRESH_COOKIE_PATH)
        return response


class MeView(generics.RetrieveAPIView):
    """Return the currently authenticated user's profile and role."""

    serializer_class = UserSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        return self.request.user


class UserViewSet(viewsets.ModelViewSet):
    """Admin-only user and role management."""

    queryset = User.objects.all().order_by("id")
    permission_classes = [IsAdmin]

    def get_serializer_class(self):
        if self.action == "create":
            return UserCreateSerializer
        return UserSerializer

