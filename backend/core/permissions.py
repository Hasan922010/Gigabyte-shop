from rest_framework.permissions import BasePermission


class RolePermission(BasePermission):
    """Check whether authenticated user has one of the allowed roles."""

    allowed_roles: tuple[str, ...] = ()

    def has_permission(self, request, view) -> bool:
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if user.is_superuser:
            return True
        return getattr(user, "role", None) in self.allowed_roles


class IsAdmin(RolePermission):
    allowed_roles = ("ADMIN",)


class IsWarehouseOrAdmin(RolePermission):
    allowed_roles = ("ADMIN", "WAREHOUSE")


class IsCashierOrAdmin(RolePermission):
    allowed_roles = ("ADMIN", "CASHIER")

