from decimal import Decimal, ROUND_HALF_UP

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.products.models import Product, ProductSerial
from apps.realtime.events import broadcast_store_event
from apps.sales.models import Supplier
from core.models import AuditLog
from .models import StockBalance, StockBatch, WarehouseDocument, WarehouseDocumentItem

def publish_stock_updates(warehouse_updates: dict[int, list[dict]]) -> None:
    """Broadcast STOCK_UPDATED WebSocket events."""
    for warehouse_id, items in warehouse_updates.items():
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


def _recompute_cost_from_batches(product: Product) -> None:
    """Recompute product.cost_price_usd from remaining FIFO batches after a receipt edit."""
    batches = list(StockBatch.objects.filter(product=product, remaining_qty__gt=0))
    total_qty = sum(b.remaining_qty for b in batches)
    if total_qty <= 0:
        return
    total_val = sum((Decimal(b.remaining_qty) * b.unit_cost_usd for b in batches), Decimal("0.00"))
    product.cost_price_usd = (total_val / Decimal(total_qty)).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    product.save(update_fields=["cost_price_usd", "updated_at"])


def update_posted_receipt_document(
    *,
    doc_id: int,
    validated_data: dict,
    user,
    correlation_id: str = "",
) -> WarehouseDocument:
    """Atomically edit a POSTED RECEIPT by reversing prior stock/FIFO/S/N/debt and re-applying."""
    items_data = validated_data.get("items")
    if items_data is None:
        raise ValidationError("Tovarlar ro'yxati kiritilishi shart.")
    if not items_data:
        raise ValidationError("Bo'sh hujjatni saqlab bo'lmaydi.")

    with transaction.atomic():
        doc = WarehouseDocument.objects.select_for_update().get(pk=doc_id)
        if doc.status != WarehouseDocument.Status.POSTED or doc.doc_type != WarehouseDocument.DocType.RECEIPT:
            raise ValidationError("Faqat tasdiqlangan Tovar kirim (RECEIPT) hujjatini tahrirlash mumkin.")
        if validated_data.get("doc_type") and validated_data["doc_type"] != WarehouseDocument.DocType.RECEIPT:
            raise ValidationError("Tasdiqlangan hujjat turini o'zgartirib bo'lmaydi.")

        old_items = list(doc.items.select_related("product").order_by("product_id", "id"))
        old_target_wh_id = doc.target_warehouse_id
        new_target_wh = validated_data.get("target_warehouse", doc.target_warehouse)
        if new_target_wh is None:
            raise ValidationError("Maqsad ombori (target_warehouse) ko'rsatilishi shart.")
        new_target_wh_id = new_target_wh.id

        old_supplier_id = doc.supplier_id
        new_supplier = validated_data.get("supplier", doc.supplier)
        if new_supplier is None:
            raise ValidationError("Tovar kirim hujjatida ta'minotchi tanlanishi shart.")
        new_supplier_id = new_supplier.id

        # 1. Verify none of this receipt's FIFO batches or serials have been sold/moved.
        old_batches = list(
            StockBatch.objects.select_for_update().filter(source_document=doc).select_related("product")
        )
        for batch in old_batches:
            if batch.remaining_qty < batch.initial_qty:
                sold_qty = batch.initial_qty - batch.remaining_qty
                raise ValidationError(
                    f"'{batch.product.name}' tovaridan {sold_qty} dona allaqachon sotilgan yoki chiqim qilingan, "
                    "ushbu kirim hujjatini tahrirlab bo'lmaydi."
                )

        old_serials = list(
            ProductSerial.objects.select_for_update().filter(purchase_doc=doc).select_related("product")
        )
        for sn in old_serials:
            if sn.status != ProductSerial.Status.IN_STOCK or sn.warehouse_id != old_target_wh_id:
                raise ValidationError(
                    f"Seriya raqami '{sn.serial_number}' ({sn.product.name}) allaqachon sotilgan yoki boshqa omborga ko'chirilgan."
                )

        # 2. Lock suppliers and all affected StockBalance rows deterministically.
        supplier_ids = sorted({sid for sid in (old_supplier_id, new_supplier_id) if sid})
        suppliers_map = {
            s.id: s for s in Supplier.objects.select_for_update().filter(id__in=supplier_ids).order_by("id")
        }

        old_qty_by_product: dict[int, int] = {}
        for item in old_items:
            old_qty_by_product[item.product_id] = old_qty_by_product.get(item.product_id, 0) + item.quantity

        pairs: list[tuple[int, int]] = []
        if old_target_wh_id:
            for pid in old_qty_by_product:
                pairs.append((old_target_wh_id, pid))
        for item in items_data:
            pairs.append((new_target_wh_id, item["product"].id))

        balances = _lock_stock_balances(pairs)

        # Check current warehouse balance covers reversal before mutating.
        if old_target_wh_id:
            for pid, old_qty in old_qty_by_product.items():
                sb = balances[(old_target_wh_id, pid)]
                if sb.quantity < old_qty:
                    prod_name = next((it.product.name for it in old_items if it.product_id == pid), f"#{pid}")
                    raise ValidationError(
                        f"'{prod_name}' ombor qoldig'i yetarli emas (mavjud: {sb.quantity}, hujjatda: {old_qty})."
                    )

        # 3. Validate supplier debt stays non-negative after adjustment.
        old_total_usd = doc.total_amount_usd
        new_total_usd = sum(
            (Decimal(item["quantity"]) * item.get("price_usd", Decimal("0.00")) for item in items_data),
            Decimal("0.00"),
        ).quantize(Decimal("0.01"))

        if old_supplier_id == new_supplier_id:
            sup = suppliers_map[new_supplier_id]
            if sup.debt_usd - old_total_usd + new_total_usd < Decimal("0.00"):
                raise ValidationError(
                    "Ta'minotchiga ushbu kirim bo'yicha to'lov qilingan, qarz manfiy bo'lib qolishi mumkin emas."
                )
        else:
            if old_supplier_id and suppliers_map[old_supplier_id].debt_usd < old_total_usd:
                raise ValidationError(
                    "Oldingi ta'minotchiga ushbu kirim bo'yicha to'lov qilingan, ta'minotchini almashtirib bo'lmaydi."
                )

        before_snapshot = {
            "doc_number": doc.doc_number,
            "target_warehouse_id": old_target_wh_id,
            "supplier_id": old_supplier_id,
            "total_amount_usd": str(old_total_usd),
            "items": [
                {
                    "product_id": it.product_id,
                    "quantity": it.quantity,
                    "price_usd": str(it.price_usd),
                }
                for it in old_items
            ],
        }

        # 4. Reverse previous stock, batches, and serials.
        StockBatch.objects.filter(source_document=doc).delete()
        ProductSerial.objects.filter(purchase_doc=doc).delete()

        changed_pairs: set[tuple[int, int]] = set()
        affected_products: dict[int, Product] = {it.product_id: it.product for it in old_items}
        if old_target_wh_id:
            for pid, old_qty in old_qty_by_product.items():
                sb = balances[(old_target_wh_id, pid)]
                sb.quantity -= old_qty
                changed_pairs.add((old_target_wh_id, pid))

        # 5. Update document header and replace items.
        doc.doc_number = validated_data.get("doc_number", doc.doc_number)
        doc.target_warehouse = new_target_wh
        doc.supplier = new_supplier
        if "exchange_rate" in validated_data:
            doc.exchange_rate = validated_data["exchange_rate"]
        doc.total_amount_usd = new_total_usd
        doc.save(
            update_fields=[
                "doc_number",
                "target_warehouse",
                "supplier",
                "exchange_rate",
                "total_amount_usd",
                "updated_at",
            ]
        )

        doc.items.all().delete()
        new_item_objs = [WarehouseDocumentItem(document=doc, **item) for item in items_data]
        WarehouseDocumentItem.objects.bulk_create(new_item_objs)

        # 6. Apply new stock, FIFO batches, serials, and selling prices.
        for item in items_data:
            product = item["product"]
            qty = item["quantity"]
            price_usd = item.get("price_usd", Decimal("0.00"))
            selling_price_usd = item.get("selling_price_usd")
            if qty <= 0:
                raise ValidationError("Kirim miqdori 0 dan katta bo'lishi shart.")

            serials = _validate_serials_count(product, item.get("serial_numbers", []), qty)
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
                            warehouse_id=new_target_wh_id,
                            status=ProductSerial.Status.IN_STOCK,
                            purchase_doc=doc,
                        )
                        for sn in serials
                    ]
                )

            batch_unit_cost = price_usd if price_usd > Decimal("0") else product.cost_price_usd
            add_fifo_batch(
                new_target_wh_id,
                product,
                qty,
                batch_unit_cost,
                source_document=doc,
            )

            sb = balances[(new_target_wh_id, product.id)]
            sb.quantity += qty
            changed_pairs.add((new_target_wh_id, product.id))
            affected_products[product.id] = product

            if selling_price_usd is not None and selling_price_usd > Decimal("0"):
                product.selling_price_usd = selling_price_usd
                product.save(update_fields=["selling_price_usd", "updated_at"])

        warehouse_updates: dict[int, list[dict]] = {}
        for wh_id, pid in sorted(changed_pairs):
            sb = balances[(wh_id, pid)]
            sb.save(update_fields=["quantity"])
            warehouse_updates.setdefault(wh_id, []).append(
                {"product_id": pid, "new_quantity": sb.quantity}
            )

        for product in affected_products.values():
            _recompute_cost_from_batches(product)

        # 7. Apply supplier debt adjustment.
        if old_supplier_id == new_supplier_id:
            sup = suppliers_map[new_supplier_id]
            sup.debt_usd = sup.debt_usd - old_total_usd + new_total_usd
            sup.save(update_fields=["debt_usd", "updated_at"])
        else:
            if old_supplier_id:
                old_sup = suppliers_map[old_supplier_id]
                old_sup.debt_usd -= old_total_usd
                old_sup.save(update_fields=["debt_usd", "updated_at"])
            new_sup = suppliers_map[new_supplier_id]
            new_sup.debt_usd += new_total_usd
            new_sup.save(update_fields=["debt_usd", "updated_at"])

        AuditLog.objects.create(
            user=user,
            action="WAREHOUSE_DOCUMENT_EDIT",
            entity_type="WarehouseDocument",
            entity_id=str(doc.id),
            before=before_snapshot,
            after={
                "doc_number": doc.doc_number,
                "target_warehouse_id": new_target_wh_id,
                "supplier_id": new_supplier_id,
                "total_amount_usd": str(new_total_usd),
                "items": [
                    {
                        "product_id": it["product"].id,
                        "quantity": it["quantity"],
                        "price_usd": str(it.get("price_usd", Decimal("0.00"))),
                    }
                    for it in items_data
                ],
            },
            correlation_id=correlation_id,
        )

        transaction.on_commit(lambda: publish_stock_updates(warehouse_updates))

    doc.refresh_from_db()
    return doc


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

