from decimal import Decimal

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from apps.currency.models import CurrencyRate
from apps.products.models import Category, Product
from apps.sales.models import Supplier
from apps.sales.services import create_sale, open_shift
from apps.users.models import User
from apps.warehouse.models import StockBatch, Warehouse, WarehouseDocument, WarehouseDocumentItem
from apps.warehouse.services import post_warehouse_document


class FifoProfitTests(TestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_user(username="fifo_admin", password="pw", role=User.Role.ADMIN)
        self.cashier = User.objects.create_user(username="fifo_cashier", password="pw", role=User.Role.CASHIER)
        self.wh = Warehouse.objects.create(name="FIFO WH", is_default=True)
        self.cat = Category.objects.create(name="FIFO Cat")
        self.sup = Supplier.objects.create(full_name="FIFO Sup", phone="+998901234567")
        self.prod = Product.objects.create(
            name="FIFO Mouse",
            sku="FIFO-1",
            barcode="4780000009991",
            category=self.cat,
            selling_price_usd=Decimal("30.00"),
        )
        CurrencyRate.objects.create(date="2026-11-24", cbu_rate=Decimal("12800.00"), shop_rate=Decimal("12800.00"))

    def _receive(self, doc_num: str, qty: int, price_usd: Decimal):
        doc = WarehouseDocument.objects.create(
            doc_number=doc_num,
            doc_type=WarehouseDocument.DocType.RECEIPT,
            target_warehouse=self.wh,
            supplier=self.sup,
            created_by=self.admin,
        )
        WarehouseDocumentItem.objects.create(
            document=doc, product=self.prod, quantity=qty, price_usd=price_usd
        )
        post_warehouse_document(doc_id=doc.id, user=self.admin)

    def test_fifo_cost_on_sale_and_role_visibility(self):
        self._receive("REC-1", 2, Decimal("10.00"))
        self._receive("REC-2", 2, Decimal("20.00"))

        open_shift(cashier=self.cashier, opening_cash_uzs=Decimal("0.00"))
        sale = create_sale(
            cashier=self.cashier,
            warehouse_id=self.wh.id,
            items=[{"product_id": self.prod.id, "quantity": 3}],
            paid_cash_usd=Decimal("90.00"),
        )
        si = sale.items.first()
        # 2 * 10 + 1 * 20 = 40 / 3 = 13.33
        self.assertEqual(si.cost_usd, Decimal("13.33"))

        remaining_batches = list(StockBatch.objects.filter(product=self.prod, remaining_qty__gt=0))
        self.assertEqual(len(remaining_batches), 1)
        self.assertEqual(remaining_batches[0].remaining_qty, 1)
        self.assertEqual(remaining_batches[0].unit_cost_usd, Decimal("20.00"))

        client = APIClient()
        client.force_authenticate(user=self.cashier)
        cashier_resp = client.get(f"/api/v1/sales/receipts/{sale.id}/")
        self.assertNotIn("cost_usd", cashier_resp.data["items"][0])

        client.force_authenticate(user=self.admin)
        admin_resp = client.get(f"/api/v1/sales/receipts/{sale.id}/")
        self.assertEqual(admin_resp.data["items"][0]["cost_usd"], "13.33")
