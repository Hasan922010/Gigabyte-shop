import logging
from decimal import Decimal, ROUND_HALF_UP

import redis
from django.conf import settings
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.products.models import Product, ProductSerial
from apps.realtime.events import broadcast_store_event
from apps.sales.models import Supplier
from core.models import AuditLog
from .models import StockBalance, StockBatch, WarehouseDocument

logger = logging.getLogger(__name__)


def _stock_cache_key(warehouse_id: int) -> str:
    return f"stock:warehouse:{warehouse_id}"


def publish_stock_updates(warehouse_updates: dict[int, list[dict]]) -> None:
    """Update Redis stock hashes and broadcast STOCK_UPDATED WebSocket events."""
    redis_client = None
    if not getattr(settings, "TESTING", False) and settings.REDIS_URL:
        try:
            redis_client = redis.from_url(settings.REDIS_URL, decode_responses=True)
        except Exception:
            logger.warning("Redis unavailable for stock cache sync", exc_info=True)

    for warehouse_id, items in warehouse_updates.items():
        if redis_client is not None and items:
            try:
                mapping = {str(item["product_id"]): str(item["new_quantity"]) for item in items}
                redis_client.hset(_stock_cache_key(warehouse_id), mapping=mapping)
            except Exception:
                logger.warning("Failed to update Redis stock hash for warehouse %s", warehouse_id, exc_info=True)

        broadcast_store_event(
            "STOCK_UPDATED",
            {"warehouse_id": warehouse_id, "items": items},
        )


def _lock_stock_balances(pairs: list[tuple[int, int]]) -> dict[tuple[int, int], StockBalance]:
    """Ensure rows exist and lock StockBalance rows in deterministic (warehouse_id, product_id) order."""
    sorted_pairs = sorted(set(pairs))
    StockBalance.objects.bulk_create(
        [StockBalance(warehouse_id=w, product_id=p, quantity=0) for w, p in sorted_pairs],
        ignore_conflicts=True,
    )

    locked: dict[tuple[int, int], StockBalance] = {}
    for warehouse_id, product_id in sorted_pairs:
        sb = StockBalance.objects.select_for_update().get(
            warehouse_id=warehouse_id, product_id=product_id
        )
        locked[(warehouse_id, product_id)] = sb
    return locked


def _validate_serials_count(product: Product, serials: list[str], expected_qty: int) -> list[str]:
    cleaned = [str(s).strip() for s in (serials or []) if str(s).strip()]
    if not product.has_serial_number or not cleaned:
        return []
    if len(cleaned) != expected_qty:
        raise ValidationError(
            f"'{product.name}' uchun {expected_qty} ta seriya raqami kiritilishi shart (kiritildi: {len(cleaned)})."
        )
    if len(set(cleaned)) != len(cleaned):
        raise ValidationError(f"'{product.name}' uchun takroriy seriya raqamlari kiritilgan.")
    return cleaned


def _recalculate_weighted_cost(product: Product, incoming_qty: int, incoming_price: Decimal) -> None:
    """Update product.cost_price_usd using weighted average across all warehouses."""
    if incoming_qty <= 0:
        return
    current_total_qty = (
        StockBalance.objects.filter(product=product).aggregate(total=Sum("quantity"))["total"] or 0
    )
    new_total_qty = current_total_qty + incoming_qty
    if new_total_qty <= 0:
        return
    total_value = (Decimal(current_total_qty) * product.cost_price_usd) + (
        Decimal(incoming_qty) * incoming_price
    )
    product.cost_price_usd = (total_value / Decimal(new_total_qty)).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    product.save(update_fields=["cost_price_usd", "updated_at"])


def add_fifo_batch(
    warehouse_id: int,
    product: Product,
    qty: int,
    unit_cost_usd: Decimal,
    source_document: WarehouseDocument | None = None,
) -> None:
    """Record a new FIFO cost layer for incoming inventory."""
    if qty <= 0:
        return
    StockBatch.objects.create(
        warehouse_id=warehouse_id,
        product=product,
        source_document=source_document,
        initial_qty=qty,
        remaining_qty=qty,
        unit_cost_usd=max(Decimal("0.00"), unit_cost_usd),
    )


def consume_fifo_batches(warehouse_id: int, product: Product, qty: int) -> Decimal:
    """Consume oldest FIFO stock batches first and return total USD cost for qty units."""
    if qty <= 0:
        return Decimal("0.00")
    remaining = qty
    total_cost = Decimal("0.00")
    batches = StockBatch.objects.select_for_update().filter(
        warehouse_id=warehouse_id,
        product=product,
        remaining_qty__gt=0,
    ).order_by("created_at", "id")
    for batch in batches:
        if remaining <= 0:
            break
        take = min(batch.remaining_qty, remaining)
        total_cost += Decimal(take) * batch.unit_cost_usd
        batch.remaining_qty -= take
        batch.save(update_fields=["remaining_qty", "updated_at"])
        remaining -= take
    if remaining > 0:
        # Fallback for pre-FIFO legacy stock without StockBatch rows.
        total_cost += Decimal(remaining) * product.cost_price_usd
    return total_cost.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def post_warehouse_document(*, doc_id: int, user, correlation_id: str = "") -> WarehouseDocument:
    """Post a DRAFT WarehouseDocument atomically, updating stock, S/N, cost price, Redis & WS."""
    with transaction.atomic():
        doc = WarehouseDocument.objects.select_for_update().get(pk=doc_id)
        if doc.status != WarehouseDocument.Status.DRAFT:
            raise ValidationError(f"Faqat DRAFT hujjat tasdiqlanishi mumkin (hozirgi holat: {doc.status}).")

        items = list(doc.items.select_related("product").order_by("product_id", "id"))
        if not items:
            raise ValidationError("Bo'sh hujjatni tasdiqlab bo'lmaydi.")

        warehouse_pairs: list[tuple[int, int]] = []
        for item in items:
            if doc.source_warehouse_id:
                warehouse_pairs.append((doc.source_warehouse_id, item.product_id))
            if doc.target_warehouse_id:
                warehouse_pairs.append((doc.target_warehouse_id, item.product_id))

        if not warehouse_pairs:
            raise ValidationError("Hujjatda ombor ko'rsatilmagan.")

        if doc.doc_type == WarehouseDocument.DocType.TRANSFER:
            if not doc.source_warehouse_id or not doc.target_warehouse_id:
                raise ValidationError("Ko'chirish hujjatida manba va maqsad ombori bo'lishi shart.")
            if doc.source_warehouse_id == doc.target_warehouse_id:
                raise ValidationError("Manba va maqsad omborlari bir xil bo'lishi mumkin emas.")

        balances = _lock_stock_balances(warehouse_pairs)
        warehouse_updates: dict[int, list[dict]] = {}
        total_amount_usd = Decimal("0.00")

        for item in items:
            product = item.product
            total_amount_usd += Decimal(item.quantity) * item.price_usd

            if doc.doc_type in (
                WarehouseDocument.DocType.INITIAL_BALANCE,
                WarehouseDocument.DocType.RECEIPT,
                WarehouseDocument.DocType.SURPLUS,
            ):
                if not doc.target_warehouse_id:
                    raise ValidationError("Maqsad ombori (target_warehouse) ko'rsatilishi shart.")
                if item.quantity <= 0:
                    raise ValidationError("Kirim miqdori 0 dan katta bo'lishi shart.")

                serials = _validate_serials_count(product, item.serial_numbers, item.quantity)
                if serials:
                    existing = set(
                        ProductSerial.objects.filter(serial_number__in=serials).values_list(
                            "serial_number", flat=True
                        )
                    )
                    if existing:
                        raise ValidationError(f"Seriya raqamlari bazada allaqachon mavjud: {sorted(existing)}")
                    ProductSerial.objects.bulk_create(
                        [
                            ProductSerial(
                                product=product,
                                serial_number=sn,
                                warehouse_id=doc.target_warehouse_id,
                                status=ProductSerial.Status.IN_STOCK,
                                purchase_doc=doc,
                            )
                            for sn in serials
                        ]
                    )

                if doc.doc_type in (
                    WarehouseDocument.DocType.RECEIPT,
                    WarehouseDocument.DocType.INITIAL_BALANCE,
                ):
                    _recalculate_weighted_cost(product, item.quantity, item.price_usd)
                    if item.selling_price_usd is not None and item.selling_price_usd > Decimal("0"):
                        product.selling_price_usd = item.selling_price_usd
                        product.save(update_fields=["selling_price_usd", "updated_at"])

                batch_unit_cost = item.price_usd if item.price_usd > Decimal("0") else product.cost_price_usd
                add_fifo_batch(
                    doc.target_warehouse_id,
                    product,
                    item.quantity,
                    batch_unit_cost,
                    source_document=doc,
                )

                sb = balances[(doc.target_warehouse_id, product.id)]
                sb.quantity += item.quantity
                sb.save(update_fields=["quantity"])
                warehouse_updates.setdefault(doc.target_warehouse_id, []).append(
                    {"product_id": product.id, "new_quantity": sb.quantity}
                )

            elif doc.doc_type == WarehouseDocument.DocType.TRANSFER:
                if item.quantity <= 0:
                    raise ValidationError("Ko'chirish miqdori 0 dan katta bo'lishi shart.")

                src_sb = balances[(doc.source_warehouse_id, product.id)]
                dst_sb = balances[(doc.target_warehouse_id, product.id)]
                if src_sb.quantity < item.quantity:
                    raise ValidationError(
                        f"'{product.name}' omborda yetarli emas (mavjud: {src_sb.quantity}, so'raldi: {item.quantity})."
                    )

                serials = _validate_serials_count(product, item.serial_numbers, item.quantity)
                if serials:
                    sn_qs = list(
                        ProductSerial.objects.select_for_update().filter(
                            product=product,
                            serial_number__in=serials,
                            warehouse_id=doc.source_warehouse_id,
                            status=ProductSerial.Status.IN_STOCK,
                        )
                    )
                    if len(sn_qs) != len(serials):
                        raise ValidationError(f"'{product.name}' uchun barcha S/N lar manba omborda mavjud emas.")
                    ProductSerial.objects.filter(id__in=[s.id for s in sn_qs]).update(
                        warehouse_id=doc.target_warehouse_id
                    )

                transferred_cost = consume_fifo_batches(doc.source_warehouse_id, product, item.quantity)
                transferred_unit_cost = (
                    (transferred_cost / Decimal(item.quantity)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                )
                add_fifo_batch(
                    doc.target_warehouse_id,
                    product,
                    item.quantity,
                    transferred_unit_cost,
                    source_document=doc,
                )

                src_sb.quantity -= item.quantity
                dst_sb.quantity += item.quantity
                src_sb.save(update_fields=["quantity"])
                dst_sb.save(update_fields=["quantity"])

                warehouse_updates.setdefault(doc.source_warehouse_id, []).append(
                    {"product_id": product.id, "new_quantity": src_sb.quantity}
                )
                warehouse_updates.setdefault(doc.target_warehouse_id, []).append(
                    {"product_id": product.id, "new_quantity": dst_sb.quantity}
                )

            elif doc.doc_type == WarehouseDocument.DocType.WRITE_OFF:
                if not doc.source_warehouse_id:
                    raise ValidationError("Manba ombori (source_warehouse) ko'rsatilishi shart.")
                if item.quantity <= 0:
                    raise ValidationError("Chiqim miqdori 0 dan katta bo'lishi shart.")

                src_sb = balances[(doc.source_warehouse_id, product.id)]
                if src_sb.quantity < item.quantity:
                    raise ValidationError(
                        f"'{product.name}' omborda yetarli emas (mavjud: {src_sb.quantity})."
                    )

                serials = _validate_serials_count(product, item.serial_numbers, item.quantity)
                if serials:
                    sn_qs = list(
                        ProductSerial.objects.select_for_update().filter(
                            product=product,
                            serial_number__in=serials,
                            warehouse_id=doc.source_warehouse_id,
                            status=ProductSerial.Status.IN_STOCK,
                        )
                    )
                    if len(sn_qs) != len(serials):
                        raise ValidationError(f"'{product.name}' uchun ko'rsatilgan S/N lar topilmadi.")
                    ProductSerial.objects.filter(id__in=[s.id for s in sn_qs]).update(
                        status=ProductSerial.Status.DEFECTIVE
                    )

                transferred_cost = consume_fifo_batches(doc.source_warehouse_id, product, item.quantity)
                transferred_unit_cost = (
                    (transferred_cost / Decimal(item.quantity)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                )
                add_fifo_batch(
                    doc.target_warehouse_id,
                    product,
                    item.quantity,
                    transferred_unit_cost,
                    source_document=doc,
                )

                consume_fifo_batches(doc.source_warehouse_id, product, item.quantity)
                src_sb.quantity -= item.quantity
                src_sb.save(update_fields=["quantity"])
                warehouse_updates.setdefault(doc.source_warehouse_id, []).append(
                    {"product_id": product.id, "new_quantity": src_sb.quantity}
                )

            elif doc.doc_type == WarehouseDocument.DocType.INVENTORY:
                wh_id = doc.target_warehouse_id or doc.source_warehouse_id
                sb = balances[(wh_id, product.id)]
                if item.quantity < 0:
                    raise ValidationError("Haqiqiy soni manfiy bo'lishi mumkin emas.")
                item.system_quantity = sb.quantity
                item.save(update_fields=["system_quantity"])

                diff = item.quantity - sb.quantity
                if diff > 0:
                    add_fifo_batch(wh_id, product, diff, product.cost_price_usd, source_document=doc)
                elif diff < 0:
                    consume_fifo_batches(wh_id, product, abs(diff))

                sb.quantity = item.quantity
                sb.save(update_fields=["quantity"])
                warehouse_updates.setdefault(wh_id, []).append(
                    {"product_id": product.id, "new_quantity": sb.quantity}
                )

        doc.status = WarehouseDocument.Status.POSTED
        doc.posted_at = timezone.now()
        doc.total_amount_usd = total_amount_usd.quantize(Decimal("0.01"))
        doc.save(update_fields=["status", "posted_at", "total_amount_usd", "updated_at"])

        if doc.doc_type == WarehouseDocument.DocType.RECEIPT:
            if not doc.supplier_id:
                raise ValidationError("Tovar kirim hujjatida ta'minotchi tanlanishi shart.")
            supplier = Supplier.objects.select_for_update().get(pk=doc.supplier_id)
            supplier.debt_usd += doc.total_amount_usd
            supplier.save(update_fields=["debt_usd", "updated_at"])

        AuditLog.objects.create(
            user=user,
            action="WAREHOUSE_DOCUMENT_POST",
            entity_type="WarehouseDocument",
            entity_id=str(doc.id),
            after={"doc_number": doc.doc_number, "doc_type": doc.doc_type, "total_amount_usd": str(doc.total_amount_usd)},
            correlation_id=correlation_id,
        )

        transaction.on_commit(lambda: publish_stock_updates(warehouse_updates))

    return doc

