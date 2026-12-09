from decimal import Decimal

from rest_framework import serializers
from rest_framework.validators import UniqueValidator

from .models import CashMovement, CashShift, Customer, DebtLedger, Sale, SaleItem, Supplier


class CustomerSerializer(serializers.ModelSerializer):
    phone = serializers.CharField(
        max_length=32,
        validators=[UniqueValidator(queryset=Customer.objects.all(), message="Ushbu telefon raqami band.")],
    )

    class Meta:
        model = Customer
        fields = ("id", "full_name", "phone", "debt_uzs", "debt_usd", "created_at")
        read_only_fields = ("id", "debt_uzs", "debt_usd", "created_at")


class SupplierSerializer(serializers.ModelSerializer):
    phone = serializers.CharField(
        max_length=32,
        validators=[UniqueValidator(queryset=Supplier.objects.all(), message="Ushbu telefon raqami band.")],
    )

    class Meta:
        model = Supplier
        fields = ("id", "full_name", "phone", "debt_uzs", "debt_usd", "created_at")
        read_only_fields = ("id", "debt_uzs", "debt_usd", "created_at")


class SupplierSettleSerializer(serializers.Serializer):
    direction = serializers.ChoiceField(choices=["PAY", "ACCRUE"], default="PAY")
    amount_uzs = serializers.DecimalField(
        max_digits=15, decimal_places=2, min_value=Decimal("0.00"), default=Decimal("0.00")
    )
    amount_usd = serializers.DecimalField(
        max_digits=12, decimal_places=2, min_value=Decimal("0.00"), default=Decimal("0.00")
    )

    def validate(self, attrs):
        if attrs["amount_uzs"] <= Decimal("0.00") and attrs["amount_usd"] <= Decimal("0.00"):
            raise serializers.ValidationError("Kamida bitta summa 0 dan katta bo'lishi shart.")
        return attrs


class DebtLedgerSerializer(serializers.ModelSerializer):
    class Meta:
        model = DebtLedger
        fields = ("id", "customer", "sale", "entry_type", "amount_uzs", "payment_method", "created_at")


class PayDebtInputSerializer(serializers.Serializer):
    amount_uzs = serializers.DecimalField(max_digits=15, decimal_places=2, min_value=Decimal("0.01"))
    payment_method = serializers.ChoiceField(choices=["CASH", "CARD", "TRANSFER"], default="CASH")


class CashShiftSerializer(serializers.ModelSerializer):
    cashier_username = serializers.CharField(source="cashier.username", read_only=True)

    class Meta:
        model = CashShift
        fields = (
            "id",
            "cashier",
            "cashier_username",
            "opened_at",
            "closed_at",
            "status",
            "opening_cash_uzs",
            "closing_cash_uzs",
        )
        read_only_fields = fields


class OpenShiftInputSerializer(serializers.Serializer):
    opening_cash_uzs = serializers.DecimalField(
        max_digits=15, decimal_places=2, min_value=Decimal("0.00"), default=Decimal("0.00")
    )


class CloseShiftInputSerializer(serializers.Serializer):
    closing_cash_uzs = serializers.DecimalField(
        max_digits=15, decimal_places=2, min_value=Decimal("0.00")
    )


class SaleItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_sku = serializers.CharField(source="product.sku", read_only=True)
    serial_number_str = serializers.CharField(
        source="serial_number.serial_number", read_only=True, default=None
    )
    returnable_quantity = serializers.SerializerMethodField()

    class Meta:
        model = SaleItem
        fields = (
            "id",
            "product",
            "product_sku",
            "product_name",
            "quantity",
            "returned_quantity",
            "returnable_quantity",
            "price_usd",
            "price_uzs",
            "cost_usd",
            "serial_number",
            "serial_number_str",
        )

    def get_returnable_quantity(self, obj) -> int:
        return max(0, obj.quantity - obj.returned_quantity)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not (user and (user.is_superuser or getattr(user, "role", None) in ("ADMIN", "WAREHOUSE"))):
            data.pop("cost_usd", None)
        return data


class SaleSerializer(serializers.ModelSerializer):
    items = SaleItemSerializer(many=True, read_only=True)
    cashier_username = serializers.CharField(source="cashier.username", read_only=True)
    customer_name = serializers.CharField(source="customer.full_name", read_only=True, default=None)

    class Meta:
        model = Sale
        fields = (
            "id",
            "receipt_number",
            "warehouse",
            "customer",
            "customer_name",
            "cashier",
            "cashier_username",
            "shift",
            "exchange_rate",
            "total_usd",
            "total_uzs",
            "discount_uzs",
            "paid_cash_uzs",
            "paid_cash_usd",
            "paid_card_uzs",
            "paid_transfer_uzs",
            "debt_uzs",
            "status",
            "created_at",
            "items",
        )


class SaleItemInputSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=1)
    price_uzs = serializers.DecimalField(
        max_digits=15, decimal_places=2, min_value=Decimal("0.00"), required=False, allow_null=True
    )
    serial_numbers = serializers.ListField(
        child=serializers.CharField(), required=False, default=list
    )


class CreateSaleInputSerializer(serializers.Serializer):
    warehouse_id = serializers.IntegerField()
    customer_id = serializers.IntegerField(required=False, allow_null=True)
    discount_uzs = serializers.DecimalField(
        max_digits=15, decimal_places=2, min_value=Decimal("0.00"), default=Decimal("0.00")
    )
    paid_cash_uzs = serializers.DecimalField(
        max_digits=15, decimal_places=2, min_value=Decimal("0.00"), default=Decimal("0.00")
    )
    paid_cash_usd = serializers.DecimalField(
        max_digits=12, decimal_places=2, min_value=Decimal("0.00"), default=Decimal("0.00")
    )
    paid_card_uzs = serializers.DecimalField(
        max_digits=15, decimal_places=2, min_value=Decimal("0.00"), default=Decimal("0.00")
    )
    paid_transfer_uzs = serializers.DecimalField(
        max_digits=15, decimal_places=2, min_value=Decimal("0.00"), default=Decimal("0.00")
    )
    debt_uzs = serializers.DecimalField(
        max_digits=15, decimal_places=2, min_value=Decimal("0.00"), default=Decimal("0.00")
    )
    items = SaleItemInputSerializer(many=True, min_length=1)


class ReturnSaleItemInputSerializer(serializers.Serializer):
    sale_item_id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=1)


class ReturnSaleInputSerializer(serializers.Serializer):
    items = ReturnSaleItemInputSerializer(many=True, required=False, default=list)


class CashMovementSerializer(serializers.ModelSerializer):
    created_by_username = serializers.CharField(source="created_by.username", read_only=True)

    class Meta:
        model = CashMovement
        fields = (
            "id",
            "shift",
            "sale",
            "movement_type",
            "amount_uzs",
            "amount_usd",
            "note",
            "created_by_username",
            "created_at",
        )


class CreateCashMovementSerializer(serializers.Serializer):
    movement_type = serializers.ChoiceField(choices=["CASH_IN", "CASH_OUT"])
    amount_uzs = serializers.DecimalField(
        max_digits=15, decimal_places=2, min_value=Decimal("0.00"), default=Decimal("0.00")
    )
    amount_usd = serializers.DecimalField(
        max_digits=12, decimal_places=2, min_value=Decimal("0.00"), default=Decimal("0.00")
    )
    note = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")

    def validate(self, attrs):
        if attrs["amount_uzs"] <= Decimal("0.00") and attrs["amount_usd"] <= Decimal("0.00"):
            raise serializers.ValidationError("Kamida bitta summa 0 dan katta bo'lishi shart.")
        return attrs

