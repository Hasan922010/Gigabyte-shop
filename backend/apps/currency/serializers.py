from decimal import Decimal

from rest_framework import serializers

from .models import CurrencyRate


class CurrencyRateSerializer(serializers.ModelSerializer):
    created_by_username = serializers.CharField(source="created_by.username", read_only=True, default=None)

    class Meta:
        model = CurrencyRate
        fields = (
            "id",
            "date",
            "cbu_rate",
            "shop_rate",
            "source",
            "created_by",
            "created_by_username",
            "created_at",
        )
        read_only_fields = fields


class ManualRateInputSerializer(serializers.Serializer):
    shop_rate = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    cbu_rate = serializers.DecimalField(
        max_digits=12, decimal_places=2, min_value=Decimal("0.01"), required=False
    )

