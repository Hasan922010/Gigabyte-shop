from decimal import Decimal
from unittest.mock import patch

from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from apps.currency.models import CurrencyRate
from apps.products.models import Category, Product
from apps.sales.models import CashShift, Supplier
from apps.users.models import User
from apps.warehouse.models import StockBalance, StockBatch, Warehouse, WarehouseDocument, WarehouseDocumentItem
from apps.warehouse.services import post_warehouse_document
from core.models import AuditLog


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

    def test_cashier_cannot_reduce_pos_price_or_exceed_discount_cap(self):
        CurrencyRate.objects.create(
            date="2026-12-10",
            cbu_rate=Decimal("12800.00"),
            shop_rate=Decimal("12800.00"),
            source=CurrencyRate.Source.MANUAL,
        )
        CashShift.objects.create(cashier=self.cashier, opening_cash_uzs=Decimal("0.00"))
        self.client.force_authenticate(user=self.cashier)

        # Price override below catalog (0 so'm) must fail for cashier
        zero_resp = self.client.post(
            reverse("sale-list"),
            {
                "warehouse_id": self.wh.id,
                "paid_cash_uzs": "0.00",
                "items": [{"product_id": self.prod.id, "quantity": 1, "price_uzs": "0.00"}],
            },
            format="json",
        )
        self.assertEqual(zero_resp.status_code, 400)

        # >10% discount must fail for cashier
        disc_resp = self.client.post(
            reverse("sale-list"),
            {
                "warehouse_id": self.wh.id,
                "discount_uzs": "2000000.00",
                "paid_cash_uzs": "6000000.00",
                "items": [{"product_id": self.prod.id, "quantity": 1}],
            },
            format="json",
        )
        self.assertEqual(disc_resp.status_code, 400)

        # Admin can apply discount and it is recorded in AuditLog
        CashShift.objects.create(cashier=self.admin, opening_cash_uzs=Decimal("0.00"))
        self.client.force_authenticate(user=self.admin)
        admin_resp = self.client.post(
            reverse("sale-list"),
            {
                "warehouse_id": self.wh.id,
                "discount_uzs": "1000000.00",
                "paid_cash_uzs": "7000000.00",
                "items": [{"product_id": self.prod.id, "quantity": 1}],
            },
            format="json",
        )
        self.assertEqual(admin_resp.status_code, 201)
        log = AuditLog.objects.filter(action="SALE_COMPLETED", entity_id=str(admin_resp.data["id"])).first()
        self.assertIsNotNone(log)
        self.assertEqual(log.after.get("discount_uzs"), "1000000.00")

    def test_reset_database_requires_flag_and_superuser_and_preserves_audit_log(self):
        self.client.force_authenticate(user=self.admin)
        with override_settings(ENABLE_DB_RESET=False):
            r_off = self.client.post(reverse("reset_database"), {"password": "StrongPass123!"}, format="json")
            self.assertEqual(r_off.status_code, 403)

        with override_settings(ENABLE_DB_RESET=True):
            # Non-superuser ADMIN is rejected
            r_admin = self.client.post(reverse("reset_database"), {"password": "StrongPass123!"}, format="json")
            self.assertEqual(r_admin.status_code, 403)

            su = User.objects.create_superuser(username="sec_su", password="StrongPass123!", email="su@example.com")
            self.client.force_authenticate(user=su)
            before_logs = AuditLog.objects.count()
            r_ok = self.client.post(reverse("reset_database"), {"password": "StrongPass123!"}, format="json")
            self.assertEqual(r_ok.status_code, 200)
            # Existing AuditLog entries preserved + SYSTEM_RESET appended
            self.assertEqual(AuditLog.objects.count(), before_logs + 1)
            self.assertTrue(AuditLog.objects.filter(action="SYSTEM_RESET").exists())

    def test_supplier_history_hides_wholesale_docs_from_cashier_and_enforces_allowed_tabs(self):
        self.client.force_authenticate(user=self.cashier)
        hist = self.client.get(reverse("supplier-history", args=[self.sup.id]))
        self.assertEqual(hist.status_code, 200)
        self.assertFalse(any(r["id"].startswith("doc-") for r in hist.data))

        # Restricting cashier allowed_tabs to ["pos"] blocks supplier endpoint on backend
        self.cashier.allowed_tabs = ["pos"]
        self.cashier.save(update_fields=["allowed_tabs"])
        blocked = self.client.get(reverse("supplier-list"))
        self.assertEqual(blocked.status_code, 403)

    def test_write_off_consumes_fifo_once_and_rejects_target_warehouse(self):
        self.client.force_authenticate(user=self.admin)
        bad = self.client.post(
            reverse("warehouse-document-list"),
            {
                "doc_number": "WO-BAD-1",
                "doc_type": WarehouseDocument.DocType.WRITE_OFF,
                "source_warehouse": self.wh.id,
                "target_warehouse": self.wh.id,
                "items": [{"product": self.prod.id, "quantity": 1}],
            },
            format="json",
        )
        self.assertEqual(bad.status_code, 400)

        ok = self.client.post(
            reverse("warehouse-document-list"),
            {
                "doc_number": "WO-OK-1",
                "doc_type": WarehouseDocument.DocType.WRITE_OFF,
                "source_warehouse": self.wh.id,
                "items": [{"product": self.prod.id, "quantity": 1}],
            },
            format="json",
        )
        self.assertEqual(ok.status_code, 201)
        with self.captureOnCommitCallbacks(execute=True):
            post_resp = self.client.post(reverse("warehouse-document-post-document", args=[ok.data["id"]]))
        self.assertEqual(post_resp.status_code, 200)
        self.assertEqual(StockBalance.objects.get(warehouse=self.wh, product=self.prod).quantity, 1)
        self.assertEqual(StockBatch.objects.get(warehouse=self.wh, product=self.prod).remaining_qty, 1)

    def test_openapi_schema_requires_admin(self):
        self.assertEqual(self.client.get(reverse("schema")).status_code, 401)
        self.client.force_authenticate(user=self.cashier)
        self.assertEqual(self.client.get(reverse("schema")).status_code, 403)
        self.client.force_authenticate(user=self.admin)
        self.assertEqual(self.client.get(reverse("schema")).status_code, 200)

    def test_lan_host_validation_weak_password_and_correlation_id_sanitization(self):
        with override_settings(ALLOW_LAN_ACCESS=True, ALLOWED_HOSTS=["*"]):
            bad_host = self.client.get("/healthz", HTTP_HOST="evil.example.com")
            self.assertEqual(bad_host.status_code, 400)
            ok_lan = self.client.get("/healthz", HTTP_HOST="192.168.1.50:8000")
            self.assertEqual(ok_lan.status_code, 200)

        # Overlong X-Correlation-ID is replaced with clean 32-char UUID
        resp = self.client.get("/healthz", HTTP_X_CORRELATION_ID="x" * 200)
        self.assertEqual(resp.status_code, 200)
        self.assertLessEqual(len(resp["X-Correlation-ID"]), 64)

        # Weak password rejected by UserCreateSerializer
        self.client.force_authenticate(user=self.admin)
        weak = self.client.post(
            reverse("user-list"),
            {"username": "weakuser", "password": "12345678", "role": User.Role.CASHIER},
            format="json",
        )
        self.assertEqual(weak.status_code, 400)
