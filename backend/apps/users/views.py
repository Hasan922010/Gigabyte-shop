from django.conf import settings
from rest_framework import generics, status, viewsets
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.tokens import RefreshToken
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
        secure=settings.COOKIE_SECURE,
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
        try:
            serializer.is_valid(raise_exception=True)
        except TokenError as exc:
            raise InvalidToken(exc.args[0]) from exc
        validated = dict(serializer.validated_data)
        new_refresh = validated.pop("refresh", None)
        response = Response(validated, status=status.HTTP_200_OK)
        if new_refresh:
            _set_refresh_cookie(response, new_refresh)
        return response


class LogoutView(APIView):
    """Blacklist the refresh token and clear the HttpOnly refresh cookie on logout."""

    permission_classes = [AllowAny]

    def post(self, request):
        raw_refresh = request.COOKIES.get(REFRESH_COOKIE_NAME) or (
            request.data.get("refresh") if isinstance(request.data, dict) else None
        )
        if raw_refresh:
            try:
                RefreshToken(str(raw_refresh)).blacklist()
            except Exception:
                pass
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

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        if instance.pk == request.user.pk:
            return Response(
                {"detail": "Joriy foydalanuvchini o'chirib bo'lmaydi."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        instance.soft_delete(user=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ResetDatabaseView(APIView):
    """Superuser-only endpoint to wipe test documents/movements when ENABLE_DB_RESET is enabled."""

    permission_classes = [IsAdmin]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "reset_db"

    def post(self, request):
        if not getattr(settings, "ENABLE_DB_RESET", False):
            return Response(
                {"detail": "Ma'lumotlar bazasini tozalash ushbu muhitda o'chirilgan."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if not request.user.is_superuser:
            return Response(
                {"detail": "Faqat superuser ma'lumotlar bazasini tozalashi mumkin."},
                status=status.HTTP_403_FORBIDDEN,
            )
        from decimal import Decimal
        from django.db import transaction
        from core.models import AuditLog
        from apps.products.models import Category, Product, ProductSerial
        from apps.sales.models import (
            CashMovement,
            CashShift,
            Customer,
            DebtLedger,
            Sale,
            SaleItem,
            Supplier,
        )
        from apps.warehouse.models import StockBalance, StockBatch, WarehouseDocument, WarehouseDocumentItem

        password = str(request.data.get("password") or "")
        if not password or not request.user.check_password(password):
            return Response(
                {"detail": "Admin paroli noto'g'ri."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        include_catalog = bool(request.data.get("include_catalog", False))

        with transaction.atomic():
            CashMovement.objects.all().delete()
            DebtLedger.objects.all().delete()
            SaleItem.objects.all().delete()
            Sale.objects.all().delete()
            CashShift.objects.all().delete()
            ProductSerial.objects.all().delete()
            WarehouseDocumentItem.objects.all().delete()
            WarehouseDocument.all_objects.all().delete()
            StockBatch.objects.all().delete()
            StockBalance.objects.all().delete()
            Customer.objects.update(debt_uzs=Decimal("0.00"))
            Supplier.objects.update(debt_uzs=Decimal("0.00"), debt_usd=Decimal("0.00"))

            if include_catalog:
                Product.all_objects.all().delete()
                Category.all_objects.all().delete()
                Customer.all_objects.all().delete()
                Supplier.all_objects.all().delete()

            AuditLog.objects.create(
                user=request.user,
                action="SYSTEM_RESET",
                entity_type="Database",
                entity_id="all",
                after={"include_catalog": include_catalog},
            )

        return Response(
            {"detail": "Ma'lumotlar bazasi muvaffaqiyatli tozalandi.", "include_catalog": include_catalog},
            status=status.HTTP_200_OK,
        )

