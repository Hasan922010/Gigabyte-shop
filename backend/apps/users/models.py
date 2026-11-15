from django.contrib.auth.models import AbstractUser
from django.db import models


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

    def __str__(self) -> str:
        return f"{self.username} ({self.role})"

