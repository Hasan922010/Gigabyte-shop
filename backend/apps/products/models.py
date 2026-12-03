from decimal import Decimal

from django.db import models
from django.db.models import Q

from core.models import SoftDeleteMixin, TimeStampedModel


class Category(SoftDeleteMixin):
    """Hierarchical product category."""

    name = models.CharField(max_length=128)
    parent = models.ForeignKey(
        "self",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="children",
    )

    class Meta:
        verbose_name_plural = "Categories"
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class Product(SoftDeleteMixin, TimeStampedModel):
    """Catalog item with USD cost/selling prices and optional S/N tracking."""

    name = models.CharField(max_length=255, db_index=True)
    sku = models.CharField(max_length=64)
    barcode = models.CharField(max_length=64, db_index=True)
    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name="products",
    )
    has_serial_number = models.BooleanField(default=False)
    warranty_months = models.PositiveIntegerField(default=12)
    cost_price_usd = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    selling_price_usd = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    fixed_price_uzs = models.DecimalField(
        max_digits=15, decimal_places=2, null=True, blank=True
    )
    image_url = models.TextField(blank=True, default="")
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.CheckConstraint(
                check=Q(cost_price_usd__gte=Decimal("0")) & Q(selling_price_usd__gte=Decimal("0")),
                name="product_prices_non_negative",
            ),
            models.UniqueConstraint(
                fields=["sku"],
                condition=Q(deleted_at__isnull=True),
                name="uniq_active_product_sku",
            ),
            models.UniqueConstraint(
                fields=["barcode"],
                condition=Q(deleted_at__isnull=True),
                name="uniq_active_product_barcode",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.sku} - {self.name}"


class ProductSerial(TimeStampedModel):
    """Individual serial number / IMEI tracking for serialized products."""

    class Status(models.TextChoices):
        IN_STOCK = "IN_STOCK", "Omborda"
        SOLD = "SOLD", "Sotilgan"
        DEFECTIVE = "DEFECTIVE", "Nuqsonli"
        IN_TRANSIT = "IN_TRANSIT", "Yo'lda"

    product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name="serials",
    )
    serial_number = models.CharField(max_length=128, unique=True, db_index=True)
    warehouse = models.ForeignKey(
        "warehouse.Warehouse",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="serials",
    )
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.IN_STOCK,
        db_index=True,
    )
    purchase_doc = models.ForeignKey(
        "warehouse.WarehouseDocument",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="purchased_serials",
    )

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["warehouse", "product"],
                condition=Q(status="IN_STOCK"),
                name="idx_serial_in_stock",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.serial_number} ({self.status})"

