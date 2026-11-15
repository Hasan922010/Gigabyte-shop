from decimal import Decimal, ROUND_HALF_UP

from django.db import transaction

from apps.currency.services import get_current_rate
from apps.realtime.events import broadcast_store_event
from core.models import AuditLog
from .models import Product


def round_uzs_to_1000(amount: Decimal) -> Decimal:
    """Round UZS amount to the nearest 1,000 so'm."""
    return (amount / Decimal("1000")).quantize(Decimal("1"), rounding=ROUND_HALF_UP) * Decimal("1000")


def calculate_uzs_price(product: Product, shop_rate: Decimal | None = None) -> Decimal | None:
    """Compute UZS selling price using fixed_price_uzs or selling_price_usd * shop_rate."""
    if product.fixed_price_uzs is not None:
        return product.fixed_price_uzs

    if shop_rate is None:
        rate_data = get_current_rate()
        if not rate_data:
            return None
        shop_rate = Decimal(str(rate_data["shop_rate"]))

    return round_uzs_to_1000(product.selling_price_usd * shop_rate)


def bulk_set_prices(*, items: list[dict], user, correlation_id: str = "") -> list[Product]:
    """Update selling prices by markup_percent or explicit selling_price_usd."""
    product_ids = [item["product_id"] for item in items]
    updated_products: list[Product] = []

    with transaction.atomic():
        products_map = {
            p.id: p
            for p in Product.objects.select_for_update()
            .filter(id__in=product_ids)
            .order_by("id")
        }

        for item in items:
            product = products_map.get(item["product_id"])
            if product is None:
                raise ValueError(f"Product {item['product_id']} not found")

            before_price = str(product.selling_price_usd)
            if item.get("selling_price_usd") is not None:
                product.selling_price_usd = item["selling_price_usd"]
            elif item.get("markup_percent") is not None:
                multiplier = Decimal("1") + (Decimal(str(item["markup_percent"])) / Decimal("100"))
                product.selling_price_usd = (product.cost_price_usd * multiplier).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )

            if "fixed_price_uzs" in item:
                product.fixed_price_uzs = item["fixed_price_uzs"]

            product.save(update_fields=["selling_price_usd", "fixed_price_uzs", "updated_at"])
            updated_products.append(product)

            AuditLog.objects.create(
                user=user,
                action="PRODUCT_PRICE_SET",
                entity_type="Product",
                entity_id=str(product.id),
                before={"selling_price_usd": before_price},
                after={
                    "selling_price_usd": str(product.selling_price_usd),
                    "fixed_price_uzs": str(product.fixed_price_uzs) if product.fixed_price_uzs is not None else None,
                },
                correlation_id=correlation_id,
            )

        updated_ids = [p.id for p in updated_products]
        transaction.on_commit(
            lambda: broadcast_store_event("PRICES_UPDATED", {"product_ids": updated_ids})
        )

    return updated_products

