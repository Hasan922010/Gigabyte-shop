import re
from decimal import Decimal

from rest_framework import serializers
from rest_framework.validators import UniqueValidator

from apps.currency.services import get_current_rate
from .models import Category, Product, ProductSerial
from .services import calculate_uzs_price

_ALLOWED_DATA_IMAGE_RE = re.compile(r"^data:image/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$")


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ("id", "name", "parent")


class ProductPOSSerializer(serializers.ModelSerializer):
    """Public/Cashier serializer — strictly excludes cost_price_usd."""

    category_name = serializers.CharField(source="category.name", read_only=True)
    price_uzs = serializers.SerializerMethodField()
    sku = serializers.CharField(
        max_length=64,
        validators=[UniqueValidator(queryset=Product.objects.all(), message="Ushbu artikul (SKU) band.")],
    )
    barcode = serializers.CharField(
        max_length=64,
        validators=[UniqueValidator(queryset=Product.objects.all(), message="Ushbu shtrix-kod band.")],
    )

    class Meta:
        model = Product
        fields = (
            "id",
            "name",
            "sku",
            "barcode",
            "category",
            "category_name",
            "has_serial_number",
            "warranty_months",
            "selling_price_usd",
            "fixed_price_uzs",
            "price_uzs",
            "image_url",
            "is_active",
        )

    def get_price_uzs(self, obj) -> Decimal | None:
        shop_rate = self.context.get("shop_rate")
        return calculate_uzs_price(obj, shop_rate=shop_rate)

    def validate_image_url(self, value: str) -> str:
        cleaned = (value or "").strip()
        if not cleaned:
            return ""
        if len(cleaned) > 512_000:
            raise serializers.ValidationError("Rasm hajmi 500 KB dan oshmasligi kerak.")
        if cleaned.startswith(("http://", "https://")) or _ALLOWED_DATA_IMAGE_RE.match(cleaned):
            return cleaned
        raise serializers.ValidationError("Faqat http(s) yoki rasm data-URI manzillariga ruxsat etiladi.")


class ProductAdminSerializer(ProductPOSSerializer):
    """Admin/Warehouse serializer — includes cost_price_usd."""

    class Meta(ProductPOSSerializer.Meta):
        fields = ProductPOSSerializer.Meta.fields + ("cost_price_usd", "created_at", "updated_at")


class ProductSerialSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_sku = serializers.CharField(source="product.sku", read_only=True)
    warehouse_name = serializers.CharField(source="warehouse.name", read_only=True, default=None)

    class Meta:
        model = ProductSerial
        fields = (
            "id",
            "product",
            "product_name",
            "product_sku",
            "serial_number",
            "warehouse",
            "warehouse_name",
            "status",
            "purchase_doc",
            "created_at",
        )
        read_only_fields = fields


class PriceSetItemSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    selling_price_usd = serializers.DecimalField(
        max_digits=12, decimal_places=2, min_value=Decimal("0.00"), required=False
    )
    markup_percent = serializers.DecimalField(
        max_digits=7, decimal_places=2, min_value=Decimal("0.00"), required=False
    )
    fixed_price_uzs = serializers.DecimalField(
        max_digits=15, decimal_places=2, min_value=Decimal("0.00"), required=False, allow_null=True
    )

    def validate(self, attrs):
        if attrs.get("selling_price_usd") is None and attrs.get("markup_percent") is None:
            raise serializers.ValidationError(
                "selling_price_usd yoki markup_percent dan biri kiritilishi shart"
            )
        return attrs


class BulkPriceSetSerializer(serializers.Serializer):
    items = PriceSetItemSerializer(many=True, min_length=1)


def get_shop_rate_for_context() -> Decimal | None:
    rate_data = get_current_rate()
    if not rate_data:
        return None
    return Decimal(str(rate_data["shop_rate"]))

