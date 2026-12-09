from decimal import Decimal

from rest_framework import serializers

from .models import StockBalance, Warehouse, WarehouseDocument, WarehouseDocumentItem


class WarehouseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Warehouse
        fields = ("id", "name", "is_default")


class StockBalanceSerializer(serializers.ModelSerializer):
    warehouse_name = serializers.CharField(source="warehouse.name", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_sku = serializers.CharField(source="product.sku", read_only=True)
    product_barcode = serializers.CharField(source="product.barcode", read_only=True)

    class Meta:
        model = StockBalance
        fields = (
            "id",
            "warehouse",
            "warehouse_name",
            "product",
            "product_sku",
            "product_barcode",
            "product_name",
            "quantity",
        )


class WarehouseDocumentItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_sku = serializers.CharField(source="product.sku", read_only=True)
    price_usd = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
        default=Decimal("0.00"),
        required=False,
    )
    selling_price_usd = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        allow_null=True,
    )

    class Meta:
        model = WarehouseDocumentItem
        fields = (
            "id",
            "product",
            "product_sku",
            "product_name",
            "quantity",
            "system_quantity",
            "price_usd",
            "selling_price_usd",
            "serial_numbers",
        )
        read_only_fields = ("id", "system_quantity")


class WarehouseDocumentSerializer(serializers.ModelSerializer):
    items = WarehouseDocumentItemSerializer(many=True)
    created_by_username = serializers.CharField(source="created_by.username", read_only=True)
    supplier_name = serializers.CharField(source="supplier.full_name", read_only=True, default=None)

    class Meta:
        model = WarehouseDocument
        fields = (
            "id",
            "doc_number",
            "doc_type",
            "status",
            "source_warehouse",
            "target_warehouse",
            "supplier",
            "supplier_name",
            "exchange_rate",
            "total_amount_usd",
            "created_by",
            "created_by_username",
            "posted_at",
            "created_at",
            "items",
        )
        read_only_fields = (
            "id",
            "status",
            "total_amount_usd",
            "created_by",
            "posted_at",
            "created_at",
        )

    def validate(self, attrs):
        doc_type = attrs.get("doc_type", getattr(self.instance, "doc_type", None))
        supplier = attrs.get("supplier", getattr(self.instance, "supplier", None))
        target_warehouse = attrs.get(
            "target_warehouse", getattr(self.instance, "target_warehouse", None)
        )
        if doc_type == WarehouseDocument.DocType.RECEIPT and not supplier:
            raise serializers.ValidationError("Tovar kirim hujjatida ta'minotchi tanlanishi shart.")
        if doc_type == WarehouseDocument.DocType.INITIAL_BALANCE and not target_warehouse:
            raise serializers.ValidationError(
                "Boshlang'ich qoldiq hujjatida ombor tanlanishi shart."
            )
        if doc_type == WarehouseDocument.DocType.WRITE_OFF and target_warehouse:
            raise serializers.ValidationError(
                "Hisobdan chiqarish hujjatida maqsad ombori bo'lmasligi kerak."
            )

        items = attrs.get("items")
        if items is not None:
            seen_products = set()
            for item in items:
                qty = item.get("quantity", 0)
                if doc_type == WarehouseDocument.DocType.INVENTORY:
                    if qty < 0:
                        raise serializers.ValidationError(
                            "Inventarizatsiya miqdori manfiy bo'lishi mumkin emas."
                        )
                elif qty <= 0:
                    raise serializers.ValidationError(
                        "Hujjatdagi har bir tovar soni 0 dan katta bo'lishi shart."
                    )
                if doc_type == WarehouseDocument.DocType.INITIAL_BALANCE:
                    product = item.get("product")
                    prod_id = getattr(product, "id", product)
                    if prod_id in seen_products:
                        raise serializers.ValidationError(
                            "Boshlang'ich qoldiq hujjatida bitta tovar takrorlanishi mumkin emas."
                        )
                    seen_products.add(prod_id)
        return attrs

    def create(self, validated_data):
        items_data = validated_data.pop("items", [])
        total_usd = sum(
            (Decimal(item.get("quantity", 0)) * item.get("price_usd", Decimal("0.00")) for item in items_data),
            Decimal("0.00"),
        ).quantize(Decimal("0.01"))
        doc = WarehouseDocument.objects.create(total_amount_usd=total_usd, **validated_data)
        WarehouseDocumentItem.objects.bulk_create(
            [WarehouseDocumentItem(document=doc, **item) for item in items_data]
        )
        return doc

    def update(self, instance, validated_data):
        items_data = validated_data.pop("items", None)
        for attr, val in validated_data.items():
            setattr(instance, attr, val)
        if items_data is not None:
            instance.items.all().delete()
            WarehouseDocumentItem.objects.bulk_create(
                [WarehouseDocumentItem(document=instance, **item) for item in items_data]
            )
            instance.total_amount_usd = sum(
                (Decimal(item.get("quantity", 0)) * item.get("price_usd", Decimal("0.00")) for item in items_data),
                Decimal("0.00"),
            ).quantize(Decimal("0.01"))
        instance.save()
        return instance

