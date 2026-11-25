from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    CookieTokenRefreshView,
    LoginView,
    LogoutView,
    MeView,
    ResetDatabaseView,
    UserViewSet,
)

router = DefaultRouter()
router.register("users", UserViewSet, basename="user")

urlpatterns = [
    path("auth/login/", LoginView.as_view(), name="token_obtain_pair"),
    path("auth/refresh/", CookieTokenRefreshView.as_view(), name="token_refresh"),
    path("auth/logout/", LogoutView.as_view(), name="auth_logout"),
    path("auth/me/", MeView.as_view(), name="auth_me"),
    path("auth/reset-database/", ResetDatabaseView.as_view(), name="reset_database"),
    path("", include(router.urls)),
]

