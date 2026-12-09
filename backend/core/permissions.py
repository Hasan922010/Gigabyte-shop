from rest_framework.permissions import BasePermission


class RolePermission(BasePermission):
    """Check whether authenticated user has an allowed role and (if configured) tab access."""

    allowed_roles: tuple[str, ...] = ()

    def has_permission(self, request, view) -> bool:
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if user.is_superuser:
            return True
        role = getattr(user, "role", None)
        if role not in self.allowed_roles:
            return False
        if role == "ADMIN":
            return True
        user_tabs = getattr(user, "allowed_tabs", None)
        required_tabs = getattr(view, "required_tabs", None)
        if user_tabs and required_tabs:
            return any(tab in user_tabs for tab in required_tabs)
        return True


class IsAdmin(RolePermission):
    allowed_roles = ("ADMIN",)


class IsWarehouseOrAdmin(RolePermission):
    allowed_roles = ("ADMIN", "WAREHOUSE")


class IsCashierOrAdmin(RolePermission):
    allowed_roles = ("ADMIN", "CASHIER")


class IsAnyRole(RolePermission):
    allowed_roles = ("ADMIN", "WAREHOUSE", "CASHIER")

