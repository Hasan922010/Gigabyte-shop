from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q

from core.models import SoftDeleteMixin, TimeStampedModel


class Customer(SoftDeleteMixin, TimeStampedModel):
    """Store customer with UZS/USD debt tracking (Nasiya)."""

    full_name = models.CharField(max_length=255, db_index=True)
    phone = models.CharField(max_length=32, db_index=True)
    debt_uzs = models.DecimalField(max_digits=15, decimal_places=2, default=Decimal("0.00"))
    debt_usd = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))

    class Meta:
        ordering = ["full_name"]
        constraints = [
            models.CheckConstraint(
                check=Q(debt_uzs__gte=Decimal("0")) & Q(debt_usd__gte=Decimal("0")),
                name="customer_debt_non_negative",
            ),
            models.UniqueConstraint(
                fields=["phone"],
                condition=Q(deleted_at__isnull=True),
                name="uniq_active_customer_phone",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.full_name} ({self.phone})"


class Supplier(SoftDeleteMixin, TimeStampedModel):
    """Store supplier with UZS/USD balance tracking (accounts payable)."""

    full_name = models.CharField(max_length=255, db_index=True)
    phone = models.CharField(max_length=32, db_index=True)
    debt_uzs = models.DecimalField(max_digits=15, decimal_places=2, default=Decimal("0.00"))
    debt_usd = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))

    class Meta:
        ordering = ["full_name"]
        constraints = [
            models.CheckConstraint(
                check=Q(debt_uzs__gte=Decimal("0")) & Q(debt_usd__gte=Decimal("0")),
                name="supplier_debt_non_negative",
            ),
            models.UniqueConstraint(
                fields=["phone"],
                condition=Q(deleted_at__isnull=True),
                name="uniq_active_supplier_phone",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.full_name} ({self.phone})"


class CashShift(models.Model):
    """Cashier shift lifecycle."""

    class Status(models.TextChoices):
        OPEN = "OPEN", "Ochiq"
        CLOSED = "CLOSED", "Yopiq"

    cashier = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="cash_shifts",
    )
    opened_at = models.DateTimeField(auto_now_add=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.OPEN, db_index=True
    )
    opening_cash_uzs = models.DecimalField(max_digits=15, decimal_places=2, default=Decimal("0.00"))
    closing_cash_uzs = models.DecimalField(
        max_digits=15, decimal_places=2, null=True, blank=True
    )

    class Meta:
        ordering = ["-opened_at"]
        indexes = [
            models.Index(fields=["cashier", "status"], name="idx_shift_cashier_status"),
            models.Index(fields=["-opened_at"], name="idx_shift_opened_at_desc"),
        ]

    def __str__(self) -> str:
        return f"Shift #{self.id} - {self.cashier.username} ({self.status})"


class Sale(TimeStampedModel):
    """POS sale receipt supporting mixed payment and nasiya."""

    class Status(models.TextChoices):
        COMPLETED = "COMPLETED", "Yakunlangan"
        RETURNED = "RETURNED", "Qaytarilgan"

    receipt_number = models.CharField(max_length=32, unique=True)
    idempotency_key = models.CharField(max_length=64, unique=True, null=True, blank=True)
    warehouse = models.ForeignKey(
        "warehouse.Warehouse",
        on_delete=models.PROTECT,
        related_name="sales",
    )
    customer = models.ForeignKey(
        Customer,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="sales",
    )
    cashier = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="sales",
    )
    shift = models.ForeignKey(
        CashShift,
        on_delete=models.PROTECT,
        related_name="sales",
    )
    exchange_rate = models.DecimalField(max_digits=12, decimal_places=2)
    total_usd = models.DecimalField(max_digits=12, decimal_places=2)
    total_uzs = models.DecimalField(max_digits=15, decimal_places=2)
    discount_uzs = models.DecimalField(max_digits=15, decimal_places=2, default=Decimal("0.00"))
    paid_cash_uzs = models.DecimalField(max_digits=15, decimal_places=2, default=Decimal("0.00"))
    paid_cash_usd = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    paid_card_uzs = models.DecimalField(max_digits=15, decimal_places=2, default=Decimal("0.00"))
    paid_transfer_uzs = models.DecimalField(max_digits=15, decimal_places=2, default=Decimal("0.00"))
    debt_uzs = models.DecimalField(max_digits=15, decimal_places=2, default=Decimal("0.00"))
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.COMPLETED, db_index=True
    )

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "-created_at"], name="idx_sale_status_created"),
            models.Index(fields=["customer", "-created_at"], name="idx_sale_customer_created"),
        ]

    def __str__(self) -> str:
        return f"{self.receipt_number} ({self.total_uzs} UZS)"


class SaleItem(models.Model):
    """Line item inside a Sale receipt."""

    sale = models.ForeignKey(
        Sale,
        on_delete=models.CASCADE,
        related_name="items",
    )
    product = models.ForeignKey(
        "products.Product",
        on_delete=models.PROTECT,
        related_name="sale_items",
    )
    quantity = models.PositiveIntegerField()
    returned_quantity = models.PositiveIntegerField(default=0)
    price_usd = models.DecimalField(max_digits=12, decimal_places=2)
    price_uzs = models.DecimalField(max_digits=15, decimal_places=2)
    cost_usd = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    serial_number = models.ForeignKey(
        "products.ProductSerial",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="sale_items",
    )

    def __str__(self) -> str:
        return f"{self.sale.receipt_number} | {self.product.sku} x{self.quantity}"


class DebtLedger(models.Model):
    """Append-only customer debt (nasiya) ledger."""

    class EntryType(models.TextChoices):
        DEBT_ADDED = "DEBT_ADDED", "Nasiya yozildi"
        DEBT_PAID = "DEBT_PAID", "Nasiya to'landi"
        RETURN_CREDIT = "RETURN_CREDIT", "Qaytarish hisobidan"

    customer = models.ForeignKey(
        Customer,
        on_delete=models.PROTECT,
        related_name="debt_entries",
    )
    sale = models.ForeignKey(
        Sale,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="debt_entries",
    )
    entry_type = models.CharField(max_length=24, choices=EntryType.choices, db_index=True)
    amount_uzs = models.DecimalField(max_digits=15, decimal_places=2)
    payment_method = models.CharField(max_length=24, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="debt_ledger_entries",
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["customer", "-created_at"], name="idx_debt_customer_created"),
        ]


class CashMovement(models.Model):
    """Cash register movement tied to a shift."""

    class MovementType(models.TextChoices):
        SALE_IN = "SALE_IN", "Savdo tushumi"
        DEBT_PAYMENT_IN = "DEBT_PAYMENT_IN", "Nasiya to'lovi"
        REFUND_OUT = "REFUND_OUT", "Qaytarish"
        CASH_IN = "CASH_IN", "Pul kirim"
        CASH_OUT = "CASH_OUT", "Pul chiqim"

    shift = models.ForeignKey(
        CashShift,
        on_delete=models.PROTECT,
        related_name="cash_movements",
    )
    sale = models.ForeignKey(
        Sale,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="cash_movements",
    )
    movement_type = models.CharField(max_length=24, choices=MovementType.choices, db_index=True)
    amount_uzs = models.DecimalField(max_digits=15, decimal_places=2, default=Decimal("0.00"))
    amount_usd = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    note = models.CharField(max_length=255, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="cash_movements",
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["shift", "-created_at"], name="idx_cashmv_shift_created"),
        ]

