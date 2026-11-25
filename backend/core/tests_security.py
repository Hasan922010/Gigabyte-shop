from decimal import Decimal
from unittest.mock import patch

from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from apps.products.models import Category, Product
from apps.sales.models import Supplier
from apps.users.models import User
from apps.warehouse.models import Warehouse, WarehouseDocument, WarehouseDocumentItem
from apps.warehouse.services import post_warehouse_document


class SecurityHardeningTests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user(username="sec_admin", password="StrongPass123!", role=User.Role.ADMIN)
        self.cashier = User.objects.create_user(username="sec_cashier", password="StrongPass123!", role=User.Role.CASHIER)
        self.wh = Warehouse.objects.create(name="Sec WH", is_default=True)
        self.cat = Category.objects.create(name="Sec Cat")
        self.sup = Supplier.objects.create(full_name="Secret Wholesale LLC", phone="+998909998877")
        self.prod = Product.objects.create(
            name="Sec GPU",
            sku="SEC-GPU-1",
            barcode="4780009998881",
            category=self.cat,
            cost_price_usd=Decimal("400.00"),
            selling_price_usd=Decimal("550.00"),
        )
        doc = WarehouseDocument.objects.create(
            doc_number="SEC-REC-1",
            doc_type=WarehouseDocument.DocType.RECEIPT,
            target_warehouse=self.wh,
            supplier=self.sup,
            created_by=self.admin,
        )
        WarehouseDocumentItem.objects.create(
            document=doc, product=self.prod, quantity=2, price_usd=Decimal("400.00")
        )
        post_warehouse_document(doc_id=doc.id, user=self.admin)
        self.client = APIClient()

    def test_cashier_cannot_see_wholesale_cost_or_supplier_in_movements(self):
        self.client.force_authenticate(user=self.cashier)
        resp = self.client.get(f"/api/v1/products/items/{self.prod.id}/movements/")
        self.assertEqual(resp.status_code, 200)
        wh_rows = [r for r in resp.data if r["source"] == "WAREHOUSE"]
        self.assertEqual(len(wh_rows), 1)
        self.assertIsNone(wh_rows[0]["price_usd"])
        self.assertEqual(wh_rows[0]["counterparty"], "—")

        # Cashier also cannot delete suppliers
        del_resp = self.client.delete(reverse("supplier-detail", args=[self.sup.id]))
        self.assertEqual(del_resp.status_code, 403)

        # Admin still sees full cost & supplier
        self.client.force_authenticate(user=self.admin)
        admin_resp = self.client.get(f"/api/v1/products/items/{self.prod.id}/movements/")
        self.assertEqual(admin_resp.data[0]["price_usd"], "400.00")
        self.assertEqual(admin_resp.data[0]["counterparty"], "Secret Wholesale LLC")

    def test_readyz_does_not_leak_exception_details(self):
        with patch("core.views.cache.set", side_effect=RuntimeError("redis://secret-host:6379/0")):
            resp = self.client.get("/readyz")
        self.assertEqual(resp.status_code, 503)
        body = resp.json()
        self.assertEqual(body["checks"]["cache"], "error")
        self.assertNotIn("secret-host", str(body))

    def test_logout_blacklists_refresh_cookie(self):
        login_resp = self.client.post(
            reverse("token_obtain_pair"),
            {"username": "sec_cashier", "password": "StrongPass123!"},
            format="json",
        )
        self.assertEqual(login_resp.status_code, 200)
        refresh_cookie = login_resp.cookies["gb_refresh"].value

        logout_resp = self.client.post(reverse("auth_logout"))
        self.assertEqual(logout_resp.status_code, 200)

        # Attempting to reuse the logged-out refresh token must fail
        reuse_resp = self.client.post(
            reverse("token_refresh"),
            {"refresh": refresh_cookie},
            format="json",
        )
        self.assertEqual(reuse_resp.status_code, 401)
