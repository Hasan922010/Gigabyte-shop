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
        if doc_type == WarehouseDocument.DocType.RECEIPT and not supplier:
            raise serializers.ValidationError("Tovar kirim hujjatida ta'minotchi tanlanishi shart.")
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

