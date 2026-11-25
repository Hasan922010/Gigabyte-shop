from django.contrib.auth.models import AbstractUser, UserManager
from django.db import models
from django.utils import timezone


class ActiveUserManager(UserManager):
    """User manager excluding soft-deleted accounts."""

    def get_queryset(self):
        return super().get_queryset().filter(deleted_at__isnull=True)


class User(AbstractUser):
    """Custom user model with ERP/POS role-based access control."""

    class Role(models.TextChoices):
        ADMIN = "ADMIN", "Administrator"
        WAREHOUSE = "WAREHOUSE", "Omborchi"
        CASHIER = "CASHIER", "Kassir / Sotuvchi"

    role = models.CharField(
        max_length=16,
        choices=Role.choices,
        default=Role.CASHIER,
        db_index=True,
    )
    phone = models.CharField(max_length=20, blank=True, default="")
    allowed_tabs = models.JSONField(default=list, blank=True)
    deleted_at = models.DateTimeField(null=True, blank=True, db_index=True)
    deleted_by = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )

    objects = ActiveUserManager()
    all_objects = UserManager()

    def soft_delete(self, user=None):
        self.deleted_at = timezone.now()
        self.deleted_by = user if (user and getattr(user, "is_authenticated", False)) else None
        self.save(update_fields=["deleted_at", "deleted_by"])

    def restore(self):
        self.deleted_at = None
        self.deleted_by = None
        self.save(update_fields=["deleted_at", "deleted_by"])

    def hard_delete(self):
        return super().delete()

    def __str__(self) -> str:
        return f"{self.username} ({self.role})"

