from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.currency.models import CurrencyRate
from apps.products.models import Category, Product, ProductSerial
from apps.warehouse.models import StockBalance, Warehouse
from .models import Customer, Supplier

User = get_user_model()


class SalesPOSFlowTests(APITestCase):
    def setUp(self):
        self.cashier = User.objects.create_user(
            username="cashier_s", password="StrongPass123!", role=User.Role.CASHIER
        )
        CurrencyRate.objects.create(
            date="2026-11-13",
            cbu_rate=Decimal("12800.00"),
            shop_rate=Decimal("12850.00"),
            source=CurrencyRate.Source.MANUAL,
        )
        self.warehouse = Warehouse.objects.create(name="Savdo zali", is_default=True)
        self.category = Category.objects.create(name="Noutbuklar")
        self.laptop = Product.objects.create(
            name="Lenovo ThinkPad",
            sku="TP-X1",
            barcode="478000000777",
            category=self.category,
            has_serial_number=True,
            cost_price_usd=Decimal("800.00"),
            selling_price_usd=Decimal("1000.00"),
        )
        StockBalance.objects.create(warehouse=self.warehouse, product=self.laptop, quantity=1)
        self.serial = ProductSerial.objects.create(
            product=self.laptop,
            serial_number="SN-THINKPAD-01",
            warehouse=self.warehouse,
            status=ProductSerial.Status.IN_STOCK,
        )
        self.customer = Customer.objects.create(full_name="Ali Valiyev", phone="+998901234567")

    def test_mixed_payment_nasiya_idempotency_and_return(self):
        self.client.force_authenticate(user=self.cashier)

        # Open shift
        shift_resp = self.client.post(
            reverse("shift_open"), {"opening_cash_uzs": "500000.00"}, format="json"
        )
        self.assertEqual(shift_resp.status_code, status.HTTP_201_CREATED)

        payload = {
            "warehouse_id": self.warehouse.id,
            "customer_id": self.customer.id,
            "paid_cash_uzs": "2850000.00",
            "paid_card_uzs": "5000000.00",
            "debt_uzs": "5000000.00",
            "items": [
                {
                    "product_id": self.laptop.id,
                    "quantity": 1,
                    "serial_numbers": ["SN-THINKPAD-01"],
                }
            ],
        }

        with self.captureOnCommitCallbacks(execute=True):
            sale_resp = self.client.post(
                reverse("sale-list"),
                payload,
                format="json",
                HTTP_IDEMPOTENCY_KEY="pos-key-001",
            )
        self.assertEqual(sale_resp.status_code, status.HTTP_201_CREATED)

        # Idempotent retry should return the exact same sale without error
        retry_resp = self.client.post(
            reverse("sale-list"),
            payload,
            format="json",
            HTTP_IDEMPOTENCY_KEY="pos-key-001",
        )
        self.assertEqual(retry_resp.data["id"], sale_resp.data["id"])

        self.serial.refresh_from_db()
        self.customer.refresh_from_db()
        self.assertEqual(self.serial.status, ProductSerial.Status.SOLD)
        self.assertEqual(self.customer.debt_uzs, Decimal("5000000.00"))
        self.assertEqual(
            StockBalance.objects.get(warehouse=self.warehouse, product=self.laptop).quantity, 0
        )

        # Return sale
        with self.captureOnCommitCallbacks(execute=True):
            ret_resp = self.client.post(
                reverse("sale-return-receipt", args=[sale_resp.data["id"]])
            )
        self.assertEqual(ret_resp.status_code, status.HTTP_200_OK)
        self.serial.refresh_from_db()
        self.customer.refresh_from_db()
        self.assertEqual(self.serial.status, ProductSerial.Status.IN_STOCK)
        self.assertEqual(self.customer.debt_uzs, Decimal("0.00"))

    def test_cash_change_capped_and_return_uses_open_shift_and_pay_debt(self):
        from .models import CashMovement, CashShift, Sale

        mouse = Product.objects.create(
            name="Logitech Mouse",
            sku="LOG-M1",
            barcode="478000000888",
            category=self.category,
            has_serial_number=False,
            cost_price_usd=Decimal("10.00"),
            selling_price_usd=Decimal("10.00"),
            fixed_price_uzs=Decimal("150000.00"),
        )
        StockBalance.objects.create(warehouse=self.warehouse, product=mouse, quantity=5)
        self.client.force_authenticate(user=self.cashier)

        shift1 = self.client.post(
            reverse("shift_open"), {"opening_cash_uzs": "0.00"}, format="json"
        ).data

        # Customer gives 200,000 UZS cash for a 150,000 UZS item (50,000 change)
        sale_resp = self.client.post(
            reverse("sale-list"),
            {
                "warehouse_id": self.warehouse.id,
                "customer_id": self.customer.id,
                "paid_cash_uzs": "100000.00",
                "debt_uzs": "100000.00",
                "items": [{"product_id": mouse.id, "quantity": 1}],
            },
            format="json",
        )
        self.assertEqual(sale_resp.status_code, status.HTTP_201_CREATED)
        sale = Sale.objects.get(pk=sale_resp.data["id"])
        self.assertEqual(sale.paid_cash_uzs, Decimal("50000.00"))
        self.assertEqual(
            CashMovement.objects.get(sale=sale, movement_type=CashMovement.MovementType.SALE_IN).amount_uzs,
            Decimal("50000.00"),
        )

        # Close shift 1, then pay debt and return sale in shift 2
        self.client.post(reverse("shift_close", args=[shift1["id"]]), {"closing_cash_uzs": "50000.00"}, format="json")
        ret_fail = self.client.post(reverse("sale-return-receipt", args=[sale.id]))
        self.assertEqual(ret_fail.status_code, status.HTTP_400_BAD_REQUEST)

        shift2 = self.client.post(reverse("shift_open"), {"opening_cash_uzs": "50000.00"}, format="json").data
        pay_resp = self.client.post(
            reverse("customer-pay-debt", args=[self.customer.id]),
            {"amount_uzs": "40000.00", "payment_method": "CASH"},
            format="json",
        )
        self.assertEqual(pay_resp.status_code, status.HTTP_200_OK)
        self.customer.refresh_from_db()
        self.assertEqual(self.customer.debt_uzs, Decimal("60000.00"))

        with self.captureOnCommitCallbacks(execute=True):
            ret_ok = self.client.post(reverse("sale-return-receipt", args=[sale.id]))
        self.assertEqual(ret_ok.status_code, status.HTTP_200_OK)
        refund_mv = CashMovement.objects.get(sale=sale, movement_type=CashMovement.MovementType.REFUND_OUT)
        self.assertEqual(refund_mv.shift_id, shift2["id"])
        self.assertEqual(refund_mv.amount_uzs, Decimal("50000.00"))
        self.assertEqual(CashShift.objects.filter(cashier=self.cashier, status=CashShift.Status.OPEN).count(), 1)

        # USD overpayment keeps full USD received and records UZS change (sdacha) as CASH_OUT
        usd_sale_resp = self.client.post(
            reverse("sale-list"),
            {
                "warehouse_id": self.warehouse.id,
                "paid_cash_usd": "20.00",
                "items": [{"product_id": mouse.id, "quantity": 1}],
            },
            format="json",
        )
        self.assertEqual(usd_sale_resp.status_code, status.HTTP_201_CREATED)
        usd_sale = Sale.objects.get(pk=usd_sale_resp.data["id"])
        self.assertEqual(usd_sale.paid_cash_usd, Decimal("20.00"))
        change_mv = CashMovement.objects.get(sale=usd_sale, movement_type=CashMovement.MovementType.CASH_OUT)
        self.assertGreater(change_mv.amount_uzs, Decimal("0.00"))

    def test_supplier_crud_and_settlement(self):
        self.client.force_authenticate(user=self.cashier)
        sup = self.client.post(
            reverse("supplier-list"),
            {"full_name": "TechnoDistri LLC", "phone": "+998909998877"},
            format="json",
        )
        self.assertEqual(sup.status_code, status.HTTP_201_CREATED)
        sid = sup.data["id"]

        accrue = self.client.post(
            reverse("supplier-settle", args=[sid]),
            {"direction": "ACCRUE", "amount_uzs": "0.00", "amount_usd": "500.00"},
            format="json",
        )
        self.assertEqual(accrue.status_code, status.HTTP_200_OK)
        self.assertEqual(Decimal(accrue.data["debt_usd"]), Decimal("500.00"))

        # Paying without an open shift or sufficient USD fails
        no_shift_pay = self.client.post(
            reverse("supplier-settle", args=[sid]),
            {"direction": "PAY", "amount_uzs": "0.00", "amount_usd": "200.00"},
            format="json",
        )
        self.assertEqual(no_shift_pay.status_code, status.HTTP_400_BAD_REQUEST)

        self.client.post(reverse("shift_open"), {"opening_cash_uzs": "0.00"}, format="json")
        self.client.post(
            reverse("cash_movement_list"),
            {"movement_type": "CASH_IN", "amount_usd": "200.00", "note": "USD kirim"},
            format="json",
        )

        pay = self.client.post(
            reverse("supplier-settle", args=[sid]),
            {"direction": "PAY", "amount_uzs": "0.00", "amount_usd": "200.00"},
            format="json",
        )
        self.assertEqual(pay.status_code, status.HTTP_200_OK)
        self.assertEqual(Decimal(pay.data["debt_usd"]), Decimal("300.00"))

        sup_hist = self.client.get(reverse("supplier-history", args=[sid]))
        self.assertEqual(sup_hist.status_code, status.HTTP_200_OK)
        self.assertEqual(len(sup_hist.data), 2)

    def test_manual_cash_in_and_out(self):
        self.client.force_authenticate(user=self.cashier)
        self.client.post(reverse("shift_open"), {"opening_cash_uzs": "0.00"}, format="json")

        mv_in = self.client.post(
            reverse("cash_movement_list"),
            {"movement_type": "CASH_IN", "amount_uzs": "250000.00", "note": "Kassa to'ldirish"},
            format="json",
        )
        self.assertEqual(mv_in.status_code, status.HTTP_201_CREATED)

        mv_out = self.client.post(
            reverse("cash_movement_list"),
            {"movement_type": "CASH_OUT", "amount_uzs": "50000.00", "note": "Tushlik xarajati"},
            format="json",
        )
        self.assertEqual(mv_out.status_code, status.HTTP_201_CREATED)
        self.assertEqual(mv_out.data["note"], "Tushlik xarajati")

        # Over-withdrawing beyond 200,000 UZS available fails
        mv_over = self.client.post(
            reverse("cash_movement_list"),
            {"movement_type": "CASH_OUT", "amount_uzs": "300000.00", "note": "Ortiqcha"},
            format="json",
        )
        self.assertEqual(mv_over.status_code, status.HTTP_400_BAD_REQUEST)

    def test_customer_history_with_debt_ledger(self):
        self.client.force_authenticate(user=self.cashier)
        self.client.post(reverse("shift_open"), {"opening_cash_uzs": "0.00"}, format="json")
        cust = self.client.post(
            reverse("customer-list"),
            {"full_name": "Vali Aliyev", "phone": "+998901234599"},
            format="json",
        ).data
        Customer.objects.filter(pk=cust["id"]).update(debt_uzs=Decimal("100000.00"))
        pay_resp = self.client.post(
            reverse("customer-pay-debt", args=[cust["id"]]),
            {"amount_uzs": "40000.00", "payment_method": "CASH"},
            format="json",
        )
        self.assertEqual(pay_resp.status_code, status.HTTP_200_OK)
        hist_resp = self.client.get(reverse("customer-history", args=[cust["id"]]))
        self.assertEqual(hist_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(hist_resp.data[0]["kind"], "DEBT_PAID")

    def test_warehouse_user_cannot_settle_or_delete_supplier(self):
        warehouse_user = User.objects.create_user(
            username="omborchi_sec", password="pass1234", role=User.Role.WAREHOUSE
        )
        sup = Supplier.objects.create(full_name="SecTest Supplier", phone="+998901112233")
        self.client.force_authenticate(user=warehouse_user)

        settle_resp = self.client.post(
            reverse("supplier-settle", args=[sup.id]),
            {"direction": "ACCRUE", "amount_uzs": "0.00", "amount_usd": "100.00"},
            format="json",
        )
        self.assertEqual(settle_resp.status_code, status.HTTP_403_FORBIDDEN)

        del_resp = self.client.delete(reverse("supplier-detail", args=[sup.id]))
        self.assertEqual(del_resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_serialized_product_requires_serial_and_supplier_uzs_to_usd_settle(self):
        self.client.force_authenticate(user=self.cashier)
        self.client.post(reverse("shift_open"), {"opening_cash_uzs": "2000000.00"}, format="json")

        # Selling serialized laptop with empty serial_numbers must fail
        bad_sale = self.client.post(
            reverse("sale-list"),
            {
                "warehouse_id": self.warehouse.id,
                "paid_cash_uzs": "13000000.00",
                "items": [{"product_id": self.laptop.id, "quantity": 1, "serial_numbers": []}],
            },
            format="json",
        )
        self.assertEqual(bad_sale.status_code, status.HTTP_400_BAD_REQUEST)

        # Settle supplier USD debt using UZS cash (1285000 UZS @ 12850 = $100.00)
        sup = Supplier.objects.create(
            full_name="Conv Supplier", phone="+998907776655", debt_usd=Decimal("150.00")
        )
        settle_resp = self.client.post(
            reverse("supplier-settle", args=[sup.id]),
            {"direction": "PAY", "amount_uzs": "1285000.00", "amount_usd": "0.00"},
            format="json",
        )
        self.assertEqual(settle_resp.status_code, status.HTTP_200_OK)
        sup.refresh_from_db()
        self.assertEqual(sup.debt_usd, Decimal("50.00"))

        # Soft-deleted customer phone can be reused immediately
        admin = User.objects.create_user(
            username="admin_reuse", password="StrongPass123!", role=User.Role.ADMIN
        )
        self.client.force_authenticate(user=admin)
        self.client.delete(reverse("customer-detail", args=[self.customer.id]))
        recreate_resp = self.client.post(
            reverse("customer-list"),
            {"full_name": "Yangi Ali", "phone": self.customer.phone},
            format="json",
        )
        self.assertEqual(recreate_resp.status_code, status.HTTP_201_CREATED)

    def test_partial_item_return_and_final_completion_to_returned(self):
        from .models import CashMovement, Sale

        mouse = Product.objects.create(
            name="Logitech G102",
            sku="LG-102",
            barcode="478000001111",
            category=self.category,
            has_serial_number=False,
            cost_price_usd=Decimal("10.00"),
            selling_price_usd=Decimal("15.00"),
            fixed_price_uzs=Decimal("100000.00"),
        )
        keyboard = Product.objects.create(
            name="Keychron K2",
            sku="KC-02",
            barcode="478000002222",
            category=self.category,
            has_serial_number=False,
            cost_price_usd=Decimal("40.00"),
            selling_price_usd=Decimal("60.00"),
            fixed_price_uzs=Decimal("500000.00"),
        )
        StockBalance.objects.create(warehouse=self.warehouse, product=mouse, quantity=5)
        StockBalance.objects.create(warehouse=self.warehouse, product=keyboard, quantity=3)

        self.client.force_authenticate(user=self.cashier)
        self.client.post(reverse("shift_open"), {"opening_cash_uzs": "100000.00"}, format="json")

        # Sell 2 mice (200,000) + 1 keyboard (500,000) = 700,000 UZS paid in cash
        sale_resp = self.client.post(
            reverse("sale-list"),
            {
                "warehouse_id": self.warehouse.id,
                "paid_cash_uzs": "700000.00",
                "items": [
                    {"product_id": mouse.id, "quantity": 2},
                    {"product_id": keyboard.id, "quantity": 1},
                ],
            },
            format="json",
        )
        self.assertEqual(sale_resp.status_code, status.HTTP_201_CREATED)
        sale_id = sale_resp.data["id"]
        mouse_item = next(i for i in sale_resp.data["items"] if i["product"] == mouse.id)
        kbd_item = next(i for i in sale_resp.data["items"] if i["product"] == keyboard.id)

        # Partial return: return 1 of 2 mice (100,000 UZS)
        with self.captureOnCommitCallbacks(execute=True):
            part_resp = self.client.post(
                reverse("sale-return-receipt", args=[sale_id]),
                {"items": [{"sale_item_id": mouse_item["id"], "quantity": 1}]},
                format="json",
            )
        self.assertEqual(part_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(part_resp.data["status"], Sale.Status.COMPLETED)
        self.assertEqual(Decimal(part_resp.data["total_uzs"]), Decimal("600000.00"))
        self.assertEqual(
            StockBalance.objects.get(warehouse=self.warehouse, product=mouse).quantity, 4
        )
        updated_mouse_item = next(i for i in part_resp.data["items"] if i["id"] == mouse_item["id"])
        self.assertEqual(updated_mouse_item["returned_quantity"], 1)
        self.assertEqual(updated_mouse_item["returnable_quantity"], 1)

        # Exceeding remaining returnable quantity (trying to return 2 when 1 left) fails with 400
        bad_ret = self.client.post(
            reverse("sale-return-receipt", args=[sale_id]),
            {"items": [{"sale_item_id": mouse_item["id"], "quantity": 2}]},
            format="json",
        )
        self.assertEqual(bad_ret.status_code, status.HTTP_400_BAD_REQUEST)

        # Return remaining items (1 mouse + 1 keyboard) -> receipt becomes RETURNED
        with self.captureOnCommitCallbacks(execute=True):
            final_resp = self.client.post(
                reverse("sale-return-receipt", args=[sale_id]),
                {
                    "items": [
                        {"sale_item_id": mouse_item["id"], "quantity": 1},
                        {"sale_item_id": kbd_item["id"], "quantity": 1},
                    ]
                },
                format="json",
            )
        self.assertEqual(final_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(final_resp.data["status"], Sale.Status.RETURNED)
        self.assertEqual(
            StockBalance.objects.get(warehouse=self.warehouse, product=mouse).quantity, 5
        )
        self.assertEqual(
            StockBalance.objects.get(warehouse=self.warehouse, product=keyboard).quantity, 3
        )
        refunds = CashMovement.objects.filter(
            sale_id=sale_id, movement_type=CashMovement.MovementType.REFUND_OUT
        )
        self.assertEqual(refunds.count(), 2)
        self.assertEqual(sum(r.amount_uzs for r in refunds), Decimal("700000.00"))

