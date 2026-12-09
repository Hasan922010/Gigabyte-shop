import uuid
from decimal import Decimal, ROUND_HALF_UP

from django.conf import settings
from django.core.exceptions import ObjectDoesNotExist
from django.db import IntegrityError, transaction
from django.db.models import Case, DecimalField, F, Sum, When
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from apps.currency.services import get_current_rate
from apps.products.models import Product, ProductSerial
from apps.products.services import calculate_uzs_price
from apps.warehouse.models import StockBalance, Warehouse
from apps.warehouse.services import add_fifo_batch, consume_fifo_batches, publish_stock_updates
from core.models import AuditLog
from .models import CashMovement, CashShift, Customer, DebtLedger, Sale, SaleItem, Supplier


def _generate_receipt_number() -> str:
    now = timezone.localtime()
    return f"CHK-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"


def _get_target_open_shift(*, user) -> CashShift | None:
    """Return user's open shift, or for admins fall back to the latest open shift."""
    qs = CashShift.objects.select_for_update().filter(status=CashShift.Status.OPEN)
    shift = qs.filter(cashier=user).first()
    if shift is None and (getattr(user, "role", None) == "ADMIN" or getattr(user, "is_superuser", False)):
        shift = qs.order_by("-opened_at").first()
    return shift


def _get_shift_available_cash(_shift: CashShift | None = None) -> tuple[Decimal, Decimal]:
    """Compute cumulative (UZS, USD) cash register balance via SQL aggregation."""
    first_shift = CashShift.objects.order_by("opened_at", "id").only("opening_cash_uzs").first()
    opening_uzs = first_shift.opening_cash_uzs if first_shift is not None else Decimal("0.00")
    out_types = (
        CashMovement.MovementType.CASH_OUT,
        CashMovement.MovementType.REFUND_OUT,
    )
    dec_field = DecimalField(max_digits=15, decimal_places=2)
    agg = CashMovement.objects.aggregate(
        net_uzs=Coalesce(
            Sum(
                Case(
                    When(movement_type__in=out_types, then=-F("amount_uzs")),
                    default=F("amount_uzs"),
                    output_field=dec_field,
                )
            ),
            Decimal("0.00"),
        ),
        net_usd=Coalesce(
            Sum(
                Case(
                    When(movement_type__in=out_types, then=-F("amount_usd")),
                    default=F("amount_usd"),
                    output_field=dec_field,
                )
            ),
            Decimal("0.00"),
        ),
    )
    return opening_uzs + agg["net_uzs"], agg["net_usd"]


def open_shift(*, cashier, opening_cash_uzs: Decimal) -> CashShift:
    with transaction.atomic():
        # Lock cashier row so concurrent open_shift calls serialize per cashier.
        cashier.__class__.objects.select_for_update().filter(pk=cashier.pk).first()
        if CashShift.objects.filter(cashier=cashier, status=CashShift.Status.OPEN).exists():
            raise ValidationError("Sizda allaqachon ochiq kassa smenasi mavjud.")
        return CashShift.objects.create(
            cashier=cashier,
            opening_cash_uzs=opening_cash_uzs,
            status=CashShift.Status.OPEN,
        )


def close_shift(*, shift_id: int, cashier, closing_cash_uzs: Decimal) -> CashShift:
    with transaction.atomic():
        try:
            shift = CashShift.objects.select_for_update().get(pk=shift_id)
        except ObjectDoesNotExist as exc:
            raise NotFound("Kassa smenasi topilmadi.") from exc
        if shift.status != CashShift.Status.OPEN:
            raise ValidationError("Kassa smenasi allaqachon yopilgan.")
        if shift.cashier_id != cashier.id and getattr(cashier, "role", None) != "ADMIN" and not cashier.is_superuser:
            raise ValidationError("Boshqa kassirning smenasini yopish mumkin emas.")
        shift.status = CashShift.Status.CLOSED
        shift.closed_at = timezone.now()
        shift.closing_cash_uzs = closing_cash_uzs
        shift.save(update_fields=["status", "closed_at", "closing_cash_uzs"])
        return shift


def create_sale(
    *,
    warehouse_id: int,
    cashier,
    items: list[dict],
    customer_id: int | None = None,
    discount_uzs: Decimal = Decimal("0.00"),
    paid_cash_uzs: Decimal = Decimal("0.00"),
    paid_cash_usd: Decimal = Decimal("0.00"),
    paid_card_uzs: Decimal = Decimal("0.00"),
    paid_transfer_uzs: Decimal = Decimal("0.00"),
    debt_uzs: Decimal = Decimal("0.00"),
    idempotency_key: str | None = None,
    correlation_id: str = "",
) -> Sale:
    """Create a POS sale atomically with select_for_update stock & S/N protection."""
    if idempotency_key:
        existing = Sale.objects.filter(idempotency_key=idempotency_key).first()
        if existing:
            return existing

    if not items:
        raise ValidationError("Savat bo'sh bo'lishi mumkin emas.")

    rate_data = get_current_rate()
    if not rate_data:
        raise ValidationError("Valyuta kursi hali belgilanmagan.")
    exchange_rate = Decimal(str(rate_data["shop_rate"]))

    with transaction.atomic():
        shift = (
            CashShift.objects.select_for_update()
            .filter(cashier=cashier, status=CashShift.Status.OPEN)
            .first()
        )
        if shift is None:
            raise ValidationError("Savdo qilishdan oldin kassa smenasini oching.")

        try:
            warehouse = Warehouse.objects.get(pk=warehouse_id)
        except ObjectDoesNotExist as exc:
            raise NotFound("Ombor topilmadi.") from exc

        customer = None
        if customer_id is not None:
            try:
                customer = Customer.objects.select_for_update().get(pk=customer_id)
            except ObjectDoesNotExist as exc:
                raise NotFound("Mijoz topilmadi.") from exc
        elif debt_uzs > Decimal("0.00"):
            raise ValidationError("Nasiya savdo uchun mijoz tanlanishi shart.")

        # Aggregate requested quantities per product to lock StockBalance deterministically
        qty_by_product: dict[int, int] = {}
        for item in items:
            pid = item["product_id"]
            qty_by_product[pid] = qty_by_product.get(pid, 0) + int(item["quantity"])

        sorted_pids = sorted(qty_by_product.keys())
        products_map = {
            p.id: p
            for p in Product.objects.filter(id__in=sorted_pids, is_active=True).order_by("id")
        }
        if len(products_map) != len(sorted_pids):
            raise ValidationError("Ba'zi tovarlar topilmadi yoki faol emas.")

        balances: dict[int, StockBalance] = {}
        for pid in sorted_pids:
            sb = (
                StockBalance.objects.select_for_update()
                .filter(warehouse=warehouse, product_id=pid)
                .first()
            )
            if sb is None or sb.quantity < qty_by_product[pid]:
                avail = sb.quantity if sb else 0
                raise ValidationError(
                    f"'{products_map[pid].name}' omborda yetarli emas (mavjud: {avail}, so'raldi: {qty_by_product[pid]})."
                )
            balances[pid] = sb

        total_uzs = Decimal("0.00")
        total_usd = Decimal("0.00")
        sale_items_to_create: list[SaleItem] = []
        serials_to_mark_sold: list[ProductSerial] = []
        price_overrides: list[dict] = []
        is_admin = bool(
            getattr(cashier, "is_superuser", False) or getattr(cashier, "role", None) == "ADMIN"
        )

        for item in items:
            product = products_map[item["product_id"]]
            qty = int(item["quantity"])
            if qty <= 0:
                raise ValidationError("Tovar soni 0 dan katta bo'lishi shart.")

            catalog_price_uzs = calculate_uzs_price(product, shop_rate=exchange_rate)
            custom_price_uzs = item.get("price_uzs")
            if custom_price_uzs is not None:
                unit_price_uzs = Decimal(str(custom_price_uzs)).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
                if not is_admin and catalog_price_uzs is not None and unit_price_uzs < catalog_price_uzs:
                    raise ValidationError(
                        "Tovar narxini katalog narxidan pasaytirish faqat administratorga ruxsat etiladi."
                    )
                if catalog_price_uzs is not None and unit_price_uzs != catalog_price_uzs:
                    price_overrides.append(
                        {
                            "product_id": product.id,
                            "catalog_uzs": str(catalog_price_uzs),
                            "applied_uzs": str(unit_price_uzs),
                        }
                    )
                unit_price_usd = (
                    (unit_price_uzs / exchange_rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                    if exchange_rate > Decimal("0.00")
                    else product.selling_price_usd
                )
            else:
                unit_price_uzs = catalog_price_uzs
                unit_price_usd = product.selling_price_usd

            total_item_cost = consume_fifo_batches(warehouse.id, product, qty)
            unit_cost_usd = (total_item_cost / Decimal(qty)).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )

            serial_list = [str(s).strip() for s in item.get("serial_numbers", []) if str(s).strip()]
            if product.has_serial_number:
                if len(serial_list) != qty or len(set(serial_list)) != qty:
                    raise ValidationError(
                        f"'{product.name}' uchun {qty} ta unikal seriya raqami kiritilishi shart."
                    )
                locked_serials = list(
                    ProductSerial.objects.select_for_update().filter(
                        product=product,
                        serial_number__in=serial_list,
                        warehouse=warehouse,
                        status=ProductSerial.Status.IN_STOCK,
                    )
                )
                if len(locked_serials) != qty:
                    raise ValidationError(
                        f"'{product.name}' uchun barcha seriya raqamlari ushbu omborda IN_STOCK holatida emas."
                    )
                for sn_obj in locked_serials:
                    serials_to_mark_sold.append(sn_obj)
                    sale_items_to_create.append(
                        SaleItem(
                            product=product,
                            quantity=1,
                            price_usd=unit_price_usd,
                            price_uzs=unit_price_uzs,
                            cost_usd=unit_cost_usd,
                            serial_number=sn_obj,
                        )
                    )
            else:
                sale_items_to_create.append(
                    SaleItem(
                        product=product,
                        quantity=qty,
                        price_usd=unit_price_usd,
                        price_uzs=unit_price_uzs,
                        cost_usd=unit_cost_usd,
                    )
                )

            total_uzs += unit_price_uzs * qty
            total_usd += unit_price_usd * qty

        if discount_uzs > total_uzs:
            raise ValidationError("Chegirma summasi chek summasidan oshmasligi kerak.")
        if discount_uzs > Decimal("0.00") and not is_admin:
            max_pct = Decimal(str(getattr(settings, "MAX_CASHIER_DISCOUNT_PERCENT", 10)))
            max_discount = (total_uzs * max_pct / Decimal("100")).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
            if discount_uzs > max_discount:
                raise ValidationError(
                    f"Kassir uchun maksimal chegirma {max_pct}% ({max_discount:,.0f} so'm)."
                )

        net_total_uzs = total_uzs - discount_uzs
        discount_usd = (
            (discount_uzs / exchange_rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            if exchange_rate > Decimal("0.00")
            else Decimal("0.00")
        )
        net_total_usd = max(Decimal("0.00"), total_usd.quantize(Decimal("0.01")) - discount_usd)

        non_cash_uzs = paid_card_uzs + paid_transfer_uzs + debt_uzs
        if non_cash_uzs > net_total_uzs:
            raise ValidationError(
                "Karta, o'tkazma va nasiya summasi chekning yakuniy summasidan oshmasligi kerak."
            )

        usd_in_uzs = (paid_cash_usd * exchange_rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        total_covered = paid_cash_uzs + usd_in_uzs + non_cash_uzs
        if total_covered < net_total_uzs:
            raise ValidationError(
                f"To'lov summasi yetarli emas (kerak: {net_total_uzs}, kiritildi: {total_covered})."
            )

        # Exclude UZS cash change (sdacha) from recorded UZS revenue; USD received stays intact
        # and any excess over UZS cash is recorded as UZS change out from the drawer.
        excess_uzs = total_covered - net_total_uzs
        effective_cash_uzs = max(Decimal("0.00"), paid_cash_uzs - excess_uzs)
        change_from_uzs_drawer = max(Decimal("0.00"), excess_uzs - paid_cash_uzs)
        effective_cash_usd = paid_cash_usd

        try:
            with transaction.atomic():
                sale = Sale.objects.create(
                    receipt_number=_generate_receipt_number(),
                    idempotency_key=idempotency_key,
                    warehouse=warehouse,
                    customer=customer,
                    cashier=cashier,
                    shift=shift,
                    exchange_rate=exchange_rate,
                    total_usd=net_total_usd,
                    total_uzs=net_total_uzs,
                    discount_uzs=discount_uzs,
                    paid_cash_uzs=effective_cash_uzs,
                    paid_cash_usd=effective_cash_usd,
                    paid_card_uzs=paid_card_uzs,
                    paid_transfer_uzs=paid_transfer_uzs,
                    debt_uzs=debt_uzs,
                )
        except IntegrityError as exc:
            if idempotency_key:
                existing = Sale.objects.filter(idempotency_key=idempotency_key, cashier=cashier).first()
                if existing:
                    return existing
                raise ValidationError("Idempotency-Key allaqachon ishlatilgan.") from exc
            raise

        for si in sale_items_to_create:
            si.sale = sale
        SaleItem.objects.bulk_create(sale_items_to_create)

        if serials_to_mark_sold:
            ProductSerial.objects.filter(id__in=[s.id for s in serials_to_mark_sold]).update(
                status=ProductSerial.Status.SOLD
            )

        stock_changes: list[dict] = []
        for pid in sorted_pids:
            sb = balances[pid]
            sb.quantity -= qty_by_product[pid]
            sb.save(update_fields=["quantity"])
            stock_changes.append({"product_id": pid, "new_quantity": sb.quantity})

        if debt_uzs > Decimal("0.00") and customer is not None:
            customer.debt_uzs += debt_uzs
            customer.save(update_fields=["debt_uzs", "updated_at"])
            DebtLedger.objects.create(
                customer=customer,
                sale=sale,
                entry_type=DebtLedger.EntryType.DEBT_ADDED,
                amount_uzs=debt_uzs,
                created_by=cashier,
            )

        if effective_cash_uzs > Decimal("0.00") or effective_cash_usd > Decimal("0.00"):
            CashMovement.objects.create(
                shift=shift,
                sale=sale,
                movement_type=CashMovement.MovementType.SALE_IN,
                amount_uzs=effective_cash_uzs,
                amount_usd=effective_cash_usd,
                note=f"Chek {sale.receipt_number}",
                created_by=cashier,
            )

        if change_from_uzs_drawer > Decimal("0.00"):
            CashMovement.objects.create(
                shift=shift,
                sale=sale,
                movement_type=CashMovement.MovementType.CASH_OUT,
                amount_uzs=change_from_uzs_drawer,
                amount_usd=Decimal("0.00"),
                note=f"Chek {sale.receipt_number} qaytim (sdacha)",
                created_by=cashier,
            )

        audit_after = {
            "receipt_number": sale.receipt_number,
            "total_uzs": str(sale.total_uzs),
            "discount_uzs": str(discount_uzs),
        }
        if price_overrides:
            audit_after["price_overrides"] = price_overrides
        AuditLog.objects.create(
            user=cashier,
            action="SALE_COMPLETED",
            entity_type="Sale",
            entity_id=str(sale.id),
            after=audit_after,
            correlation_id=correlation_id,
        )

        transaction.on_commit(lambda: publish_stock_updates({warehouse.id: stock_changes}))

    return sale


def return_sale(
    *,
    sale_id: int,
    user,
    items: list[dict] | None = None,
    correlation_id: str = "",
) -> Sale:
    """Return a completed sale (full or selected items), restoring stock, S/N, debt & cash."""
    with transaction.atomic():
        open_shift_obj = _get_target_open_shift(user=user)
        if open_shift_obj is None:
            raise ValidationError("Qaytarish uchun ochiq kassa smenasi kerak.")

        try:
            sale = Sale.objects.select_for_update().get(pk=sale_id)
        except ObjectDoesNotExist as exc:
            raise NotFound("Savdo cheki topilmadi.") from exc
        if sale.status != Sale.Status.COMPLETED:
            raise ValidationError("Faqat COMPLETED holatdagi chekni qaytarish mumkin.")

        all_items = list(
            sale.items.select_for_update(of=("self",))
            .select_related("product", "serial_number")
            .order_by("id")
        )
        items_by_id = {si.id: si for si in all_items}

        req_by_id: dict[int, int] = {}
        if items:
            for row in items:
                si_id = int(row["sale_item_id"])
                qty = int(row["quantity"])
                if si_id not in items_by_id:
                    raise ValidationError("Ko'rsatilgan tovar ushbu chekda topilmadi.")
                req_by_id[si_id] = req_by_id.get(si_id, 0) + qty

            for si_id, req_qty in req_by_id.items():
                si = items_by_id[si_id]
                available = si.quantity - si.returned_quantity
                if req_qty <= 0 or req_qty > available:
                    raise ValidationError(
                        f"'{si.product.name}' uchun ko'pi bilan {available} dona qaytarish mumkin."
                    )
        else:
            for si in all_items:
                available = si.quantity - si.returned_quantity
                if available > 0:
                    req_by_id[si.id] = available

        if not req_by_id:
            raise ValidationError("Chekda qaytariladigan tovar qolmagan.")

        selected_pairs = [(items_by_id[si_id], req_by_id[si_id]) for si_id in sorted(req_by_id.keys())]
        is_full_remainder = all(
            (si.returned_quantity + req_by_id.get(si.id, 0)) == si.quantity for si in all_items
        )

        remaining_gross_uzs = sum(
            (si.price_uzs * Decimal(si.quantity - si.returned_quantity) for si in all_items),
            Decimal("0.00"),
        )
        selected_gross_uzs = sum(
            (si.price_uzs * Decimal(req_qty) for si, req_qty in selected_pairs),
            Decimal("0.00"),
        )

        if is_full_remainder:
            refund_uzs = sale.total_uzs
            refund_usd = sale.total_usd
        else:
            if remaining_gross_uzs > Decimal("0.00"):
                refund_uzs = (
                    sale.total_uzs * selected_gross_uzs / remaining_gross_uzs
                ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            else:
                refund_uzs = Decimal("0.00")
            refund_uzs = min(refund_uzs, sale.total_uzs)
            if sale.exchange_rate > Decimal("0.00"):
                refund_usd = (refund_uzs / sale.exchange_rate).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
            else:
                refund_usd = Decimal("0.00")
            refund_usd = min(refund_usd, sale.total_usd)

        qty_by_product: dict[int, int] = {}
        serial_ids: list[int] = []
        returned_names: list[str] = []

        for si, req_qty in selected_pairs:
            si.returned_quantity += req_qty
            si.save(update_fields=["returned_quantity"])
            qty_by_product[si.product_id] = qty_by_product.get(si.product_id, 0) + req_qty
            returned_names.append(f"{si.product.name} x{req_qty}")
            if si.serial_number_id:
                serial_ids.append(si.serial_number_id)
            add_fifo_batch(
                sale.warehouse_id,
                si.product,
                req_qty,
                si.cost_usd if si.cost_usd > Decimal("0.00") else si.product.cost_price_usd,
            )

        stock_changes: list[dict] = []
        for pid in sorted(qty_by_product.keys()):
            sb, _ = StockBalance.objects.select_for_update().get_or_create(
                warehouse_id=sale.warehouse_id, product_id=pid, defaults={"quantity": 0}
            )
            sb.quantity += qty_by_product[pid]
            sb.save(update_fields=["quantity"])
            stock_changes.append({"product_id": pid, "new_quantity": sb.quantity})

        if serial_ids:
            ProductSerial.objects.filter(id__in=serial_ids).update(
                status=ProductSerial.Status.IN_STOCK, warehouse_id=sale.warehouse_id
            )

        note_suffix = ", ".join(returned_names)[:180]

        if is_full_remainder:
            if sale.debt_uzs > Decimal("0.00") and sale.customer_id:
                customer = Customer.objects.select_for_update().get(pk=sale.customer_id)
                credit = min(customer.debt_uzs, sale.debt_uzs)
                if credit > Decimal("0.00"):
                    customer.debt_uzs -= credit
                    customer.save(update_fields=["debt_uzs", "updated_at"])
                    DebtLedger.objects.create(
                        customer=customer,
                        sale=sale,
                        entry_type=DebtLedger.EntryType.RETURN_CREDIT,
                        amount_uzs=credit,
                        created_by=user,
                    )

            if sale.paid_cash_uzs > Decimal("0.00") or sale.paid_cash_usd > Decimal("0.00"):
                avail_uzs, avail_usd = _get_shift_available_cash(open_shift_obj)
                if sale.paid_cash_uzs > avail_uzs:
                    raise ValidationError(
                        f"Qaytarish uchun kassada UZS yetarli emas (mavjud: {avail_uzs:,.2f} so'm)."
                    )
                if sale.paid_cash_usd > avail_usd:
                    raise ValidationError(
                        f"Qaytarish uchun kassada USD yetarli emas (mavjud: {avail_usd:,.2f} $)."
                    )
                CashMovement.objects.create(
                    shift=open_shift_obj,
                    sale=sale,
                    movement_type=CashMovement.MovementType.REFUND_OUT,
                    amount_uzs=sale.paid_cash_uzs,
                    amount_usd=sale.paid_cash_usd,
                    note=f"Chek qaytarish {sale.receipt_number}: {note_suffix}"[:255],
                    created_by=user,
                )

            sale.status = Sale.Status.RETURNED
            sale.save(update_fields=["status", "updated_at"])
            audit_action = "SALE_RETURNED"
        else:
            rem_refund_uzs = refund_uzs
            if sale.debt_uzs > Decimal("0.00") and sale.customer_id and rem_refund_uzs > Decimal("0.00"):
                customer = Customer.objects.select_for_update().get(pk=sale.customer_id)
                sale_debt_reduce = min(rem_refund_uzs, sale.debt_uzs)
                customer_credit = min(customer.debt_uzs, sale_debt_reduce)
                if customer_credit > Decimal("0.00"):
                    customer.debt_uzs -= customer_credit
                    customer.save(update_fields=["debt_uzs", "updated_at"])
                    DebtLedger.objects.create(
                        customer=customer,
                        sale=sale,
                        entry_type=DebtLedger.EntryType.RETURN_CREDIT,
                        amount_uzs=customer_credit,
                        created_by=user,
                    )
                sale.debt_uzs -= sale_debt_reduce
                rem_refund_uzs -= sale_debt_reduce

            cash_refund_uzs = min(rem_refund_uzs, sale.paid_cash_uzs)
            sale.paid_cash_uzs -= cash_refund_uzs
            rem_refund_uzs -= cash_refund_uzs

            cash_refund_usd = Decimal("0.00")
            if (
                rem_refund_uzs > Decimal("0.00")
                and sale.paid_cash_usd > Decimal("0.00")
                and sale.exchange_rate > Decimal("0.00")
            ):
                needed_usd = (rem_refund_uzs / sale.exchange_rate).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
                cash_refund_usd = min(needed_usd, sale.paid_cash_usd)
                sale.paid_cash_usd -= cash_refund_usd
                usd_covered_uzs = (cash_refund_usd * sale.exchange_rate).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
                rem_refund_uzs = max(Decimal("0.00"), rem_refund_uzs - usd_covered_uzs)

            card_reduce = min(rem_refund_uzs, sale.paid_card_uzs)
            sale.paid_card_uzs -= card_reduce
            rem_refund_uzs -= card_reduce

            transfer_reduce = min(rem_refund_uzs, sale.paid_transfer_uzs)
            sale.paid_transfer_uzs -= transfer_reduce
            rem_refund_uzs -= transfer_reduce

            if cash_refund_uzs > Decimal("0.00") or cash_refund_usd > Decimal("0.00"):
                avail_uzs, avail_usd = _get_shift_available_cash(open_shift_obj)
                if cash_refund_uzs > avail_uzs:
                    raise ValidationError(
                        f"Qaytarish uchun kassada UZS yetarli emas (mavjud: {avail_uzs:,.2f} so'm)."
                    )
                if cash_refund_usd > avail_usd:
                    raise ValidationError(
                        f"Qaytarish uchun kassada USD yetarli emas (mavjud: {avail_usd:,.2f} $)."
                    )
                CashMovement.objects.create(
                    shift=open_shift_obj,
                    sale=sale,
                    movement_type=CashMovement.MovementType.REFUND_OUT,
                    amount_uzs=cash_refund_uzs,
                    amount_usd=cash_refund_usd,
                    note=f"Qisman qaytarish {sale.receipt_number}: {note_suffix}"[:255],
                    created_by=user,
                )

            sale.total_uzs = max(Decimal("0.00"), sale.total_uzs - refund_uzs)
            sale.total_usd = max(Decimal("0.00"), sale.total_usd - refund_usd)
            sale.save(
                update_fields=[
                    "total_uzs",
                    "total_usd",
                    "paid_cash_uzs",
                    "paid_cash_usd",
                    "paid_card_uzs",
                    "paid_transfer_uzs",
                    "debt_uzs",
                    "updated_at",
                ]
            )
            audit_action = "SALE_PARTIAL_RETURN"

        AuditLog.objects.create(
            user=user,
            action=audit_action,
            entity_type="Sale",
            entity_id=str(sale.id),
            after={
                "receipt_number": sale.receipt_number,
                "refund_uzs": str(refund_uzs),
                "items": [{"sale_item_id": si.id, "quantity": q} for si, q in selected_pairs],
            },
            correlation_id=correlation_id,
        )

        transaction.on_commit(lambda: publish_stock_updates({sale.warehouse_id: stock_changes}))

    return sale


def pay_customer_debt(
    *, customer_id: int, amount_uzs: Decimal, payment_method: str, user, correlation_id: str = ""
) -> Customer:
    """Record a customer debt payment against an open cash shift."""
    if amount_uzs <= Decimal("0.00"):
        raise ValidationError("To'lov summasi 0 dan katta bo'lishi shart.")

    with transaction.atomic():
        shift = (
            CashShift.objects.select_for_update()
            .filter(cashier=user, status=CashShift.Status.OPEN)
            .first()
        )
        if shift is None:
            raise ValidationError("Qarz to'lovini qabul qilish uchun ochiq kassa smenasi kerak.")

        try:
            customer = Customer.objects.select_for_update().get(pk=customer_id)
        except ObjectDoesNotExist as exc:
            raise NotFound("Mijoz topilmadi.") from exc
        if amount_uzs > customer.debt_uzs:
            raise ValidationError(f"To'lov summasi qarzdan ({customer.debt_uzs}) oshmasligi kerak.")

        customer.debt_uzs -= amount_uzs
        customer.save(update_fields=["debt_uzs", "updated_at"])

        DebtLedger.objects.create(
            customer=customer,
            entry_type=DebtLedger.EntryType.DEBT_PAID,
            amount_uzs=amount_uzs,
            payment_method=payment_method,
            created_by=user,
        )

        if payment_method == "CASH":
            CashMovement.objects.create(
                shift=shift,
                movement_type=CashMovement.MovementType.DEBT_PAYMENT_IN,
                amount_uzs=amount_uzs,
                created_by=user,
            )

        AuditLog.objects.create(
            user=user,
            action="CUSTOMER_DEBT_PAID",
            entity_type="Customer",
            entity_id=str(customer.id),
            after={"paid_uzs": str(amount_uzs), "remaining_debt_uzs": str(customer.debt_uzs)},
            correlation_id=correlation_id,
        )

    return customer


def settle_supplier_debt(
    *,
    supplier_id: int,
    direction: str,
    amount_uzs: Decimal,
    amount_usd: Decimal,
    user,
    correlation_id: str = "",
) -> Supplier:
    """Accrue or pay off supplier balance atomically."""
    with transaction.atomic():
        try:
            supplier = Supplier.objects.select_for_update().get(pk=supplier_id)
        except ObjectDoesNotExist as exc:
            raise NotFound("Ta'minotchi topilmadi.") from exc

        if direction == "PAY":
            remaining_uzs = amount_uzs
            remaining_usd = amount_usd
            if remaining_uzs > supplier.debt_uzs:
                excess_uzs = remaining_uzs - supplier.debt_uzs
                rate_data = get_current_rate()
                shop_rate = Decimal(str(rate_data["shop_rate"])) if rate_data else Decimal("0.00")
                if shop_rate > Decimal("0.00") and supplier.debt_usd > Decimal("0.00"):
                    converted_usd = (excess_uzs / shop_rate).quantize(
                        Decimal("0.01"), rounding=ROUND_HALF_UP
                    )
                    if converted_usd + remaining_usd > supplier.debt_usd:
                        raise ValidationError("To'lov summasi ta'minotchi oldidagi qarzdan oshmasligi kerak.")
                    supplier.debt_uzs = Decimal("0.00")
                    supplier.debt_usd -= converted_usd + remaining_usd
                else:
                    raise ValidationError("To'lov summasi ta'minotchi oldidagi qarzdan oshmasligi kerak.")
            else:
                if remaining_usd > supplier.debt_usd:
                    raise ValidationError("To'lov summasi ta'minotchi oldidagi qarzdan oshmasligi kerak.")
                supplier.debt_uzs -= remaining_uzs
                supplier.debt_usd -= remaining_usd
        else:
            supplier.debt_uzs += amount_uzs
            supplier.debt_usd += amount_usd

        supplier.save(update_fields=["debt_uzs", "debt_usd", "updated_at"])
        if direction == "PAY" and (amount_uzs > Decimal("0.00") or amount_usd > Decimal("0.00")):
            open_shift_obj = _get_target_open_shift(user=user)
            if open_shift_obj is None:
                raise ValidationError("Ta'minotchiga to'lov qilish uchun kassa smenasi ochiq bo'lishi kerak.")

            avail_uzs, avail_usd = _get_shift_available_cash(open_shift_obj)
            if amount_uzs > avail_uzs:
                raise ValidationError(
                    f"Kassada UZS mablag' yetarli emas (mavjud: {avail_uzs:,.2f} so'm)."
                )
            if amount_usd > avail_usd:
                raise ValidationError(
                    f"Kassada USD mablag' yetarli emas (mavjud: {avail_usd:,.2f} $)."
                )

            CashMovement.objects.create(
                shift=open_shift_obj,
                movement_type=CashMovement.MovementType.CASH_OUT,
                amount_uzs=amount_uzs,
                amount_usd=amount_usd,
                note=f"Ta'minotchi to'lovi: {supplier.full_name}",
                created_by=user,
            )
        AuditLog.objects.create(
            user=user,
            action=f"SUPPLIER_{direction}",
            entity_type="Supplier",
            entity_id=str(supplier.id),
            after={
                "amount_uzs": str(amount_uzs),
                "amount_usd": str(amount_usd),
                "debt_uzs": str(supplier.debt_uzs),
                "debt_usd": str(supplier.debt_usd),
            },
            correlation_id=correlation_id,
        )
    return supplier


def create_cash_movement(
    *,
    movement_type: str,
    amount_uzs: Decimal,
    amount_usd: Decimal,
    note: str,
    user,
    correlation_id: str = "",
) -> CashMovement:
    """Record a manual cash-in or cash-out movement against an open cash shift."""
    with transaction.atomic():
        shift = _get_target_open_shift(user=user)
        if shift is None:
            raise ValidationError("Kassa harakati uchun ochiq smena bo'lishi shart.")

        if movement_type == CashMovement.MovementType.CASH_OUT:
            avail_uzs, avail_usd = _get_shift_available_cash(shift)
            if amount_uzs > avail_uzs:
                raise ValidationError(
                    f"Kassada UZS mablag' yetarli emas (mavjud: {avail_uzs:,.2f} so'm)."
                )
            if amount_usd > avail_usd:
                raise ValidationError(
                    f"Kassada USD mablag' yetarli emas (mavjud: {avail_usd:,.2f} $)."
                )

        mv = CashMovement.objects.create(
            shift=shift,
            movement_type=movement_type,
            amount_uzs=amount_uzs,
            amount_usd=amount_usd,
            note=note,
            created_by=user,
        )
        AuditLog.objects.create(
            user=user,
            action=f"MANUAL_{movement_type}",
            entity_type="CashMovement",
            entity_id=str(mv.id),
            after={"amount_uzs": str(amount_uzs), "amount_usd": str(amount_usd), "note": note},
            correlation_id=correlation_id,
        )
    return mv

