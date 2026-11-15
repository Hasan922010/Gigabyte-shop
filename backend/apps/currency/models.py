from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q


class CurrencyRate(models.Model):
    """Daily CBU and internal shop USD->UZS exchange rates."""

    class Source(models.TextChoices):
        API = "API", "CBU API"
        MANUAL = "MANUAL", "Qo'lda kiritilgan"

    date = models.DateField(db_index=True)
    cbu_rate = models.DecimalField(max_digits=12, decimal_places=2)
    shop_rate = models.DecimalField(max_digits=12, decimal_places=2)
    source = models.CharField(max_length=16, choices=Source.choices, default=Source.MANUAL)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="currency_rates",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-date", "-created_at"]
        indexes = [
            models.Index(fields=["-date", "-created_at"], name="idx_currency_latest"),
        ]
        constraints = [
            models.CheckConstraint(
                check=Q(cbu_rate__gt=Decimal("0")) & Q(shop_rate__gt=Decimal("0")),
                name="currency_rates_positive",
            ),
            models.UniqueConstraint(
                fields=["date"],
                condition=Q(source="API"),
                name="uniq_cbu_api_rate_per_date",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.date} | shop={self.shop_rate} | cbu={self.cbu_rate} ({self.source})"

