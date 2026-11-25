from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q

from core.models import SoftDeleteMixin, TimeStampedModel


class Warehouse(SoftDeleteMixin):
    """Physical or virtual store/warehouse location."""

    name = models.CharField(max_length=128, unique=True)
    is_default = models.BooleanField(default=False)

    class Meta:
        ordering = ["id"]

    def __str__(self) -> str:
        return self.name


class StockBalance(models.Model):
    """Current product quantity per warehouse."""

    warehouse = models.ForeignKey(
        Warehouse,
        on_delete=models.CASCADE,
        related_name="stock_balances",
    )
    product = models.ForeignKey(
        "products.Product",
        on_delete=models.CASCADE,
        related_name="stock_balances",
    )
    quantity = models.IntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["warehouse", "product"],
                name="uniq_stock_warehouse_product",
            ),
            models.CheckConstraint(
                check=Q(quantity__gte=0),
                name="stock_quantity_non_negative",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.warehouse.name} | {self.product.sku}: {self.quantity}"


class WarehouseDocument(SoftDeleteMixin, TimeStampedModel):
    """1C-style warehouse document header."""

    class DocType(models.TextChoices):
        INITIAL_BALANCE = "INITIAL_BALANCE", "Boshlang'ich qoldiq"
        RECEIPT = "RECEIPT", "Tovar kirim"
        TRANSFER = "TRANSFER", "Ombordan omborga ko'chirish"
        INVENTORY = "INVENTORY", "Inventarizatsiya"
        WRITE_OFF = "WRITE_OFF", "Hisobdan chiqarish"
        SURPLUS = "SURPLUS", "Ortiqcha kirim"

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Qoralama"
        POSTED = "POSTED", "Tasdiqlangan"
        CANCELLED = "CANCELLED", "Bekor qilingan"

    doc_number = models.CharField(max_length=32, unique=True)
    doc_type = models.CharField(max_length=24, choices=DocType.choices, db_index=True)
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.DRAFT, db_index=True
    )
    source_warehouse = models.ForeignKey(
        Warehouse,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="outgoing_documents",
    )
    target_warehouse = models.ForeignKey(
        Warehouse,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="incoming_documents",
    )
    supplier = models.ForeignKey(
        "sales.Supplier",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="warehouse_documents",
    )
    exchange_rate = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    total_amount_usd = models.DecimalField(max_digits=14, decimal_places=2, default=Decimal("0.00"))
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="warehouse_documents",
    )
    posted_at = models.DateTimeField(null=True, blank=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "-created_at"], name="idx_whdoc_status_created"),
            models.Index(
                fields=["supplier", "status", "-created_at"],
                name="idx_whdoc_sup_stat_created",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.doc_number} ({self.doc_type} - {self.status})"


class WarehouseDocumentItem(models.Model):
    """Line item inside a WarehouseDocument."""

    document = models.ForeignKey(
        WarehouseDocument,
        on_delete=models.CASCADE,
        related_name="items",
    )
    product = models.ForeignKey(
        "products.Product",
        on_delete=models.PROTECT,
        related_name="warehouse_items",
    )
    quantity = models.IntegerField()
    system_quantity = models.IntegerField(null=True, blank=True)
    price_usd = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    selling_price_usd = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True
    )
    serial_numbers = models.JSONField(default=list, blank=True)

    class Meta:
        ordering = ["id"]

    def __str__(self) -> str:
        return f"{self.document.doc_number} | {self.product.sku} x{self.quantity}"


class StockBatch(TimeStampedModel):
    """FIFO cost layer for incoming inventory per warehouse and product."""

    warehouse = models.ForeignKey(
        Warehouse,
        on_delete=models.CASCADE,
        related_name="stock_batches",
    )
    product = models.ForeignKey(
        "products.Product",
        on_delete=models.CASCADE,
        related_name="stock_batches",
    )
    source_document = models.ForeignKey(
        WarehouseDocument,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="stock_batches",
    )
    initial_qty = models.PositiveIntegerField()
    remaining_qty = models.PositiveIntegerField()
    unit_cost_usd = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))

    class Meta:
        ordering = ["created_at", "id"]
        indexes = [
            models.Index(
                fields=["warehouse", "product", "created_at", "id"],
                name="idx_batch_fifo_lookup",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.warehouse.name} | {self.product.sku}: {self.remaining_qty}/{self.initial_qty} @ ${self.unit_cost_usd}"

