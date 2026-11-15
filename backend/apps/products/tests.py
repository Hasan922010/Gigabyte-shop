from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.currency.models import CurrencyRate
from .models import Category, Product

User = get_user_model()


class ProductsRBACAndPricingTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="admin_p", password="StrongPass123!", role=User.Role.ADMIN
        )
        self.cashier = User.objects.create_user(
            username="cashier_p", password="StrongPass123!", role=User.Role.CASHIER
        )
        CurrencyRate.objects.create(
            date="2026-11-13",
            cbu_rate=Decimal("12800.00"),
            shop_rate=Decimal("12850.00"),
            source=CurrencyRate.Source.MANUAL,
        )
        self.category = Category.objects.create(name="Noutbuklar")
        self.product = Product.objects.create(
            name="ASUS ROG Strix",
            sku="ROG-001",
            barcode="478000000001",
            category=self.category,
            has_serial_number=True,
            cost_price_usd=Decimal("1000.00"),
            selling_price_usd=Decimal("1200.00"),
        )

    def test_cashier_cannot_see_cost_price(self):
        self.client.force_authenticate(user=self.cashier)
        resp = self.client.get(reverse("product-detail", args=[self.product.id]))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertNotIn("cost_price_usd", resp.data)
        self.assertEqual(Decimal(resp.data["price_uzs"]), Decimal("15420000"))

    def test_admin_bulk_price_set_by_markup(self):
        self.client.force_authenticate(user=self.admin)
        with self.captureOnCommitCallbacks(execute=True):
            resp = self.client.post(
                reverse("product_price_set"),
                {"items": [{"product_id": self.product.id, "markup_percent": "25.00"}]},
                format="json",
            )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.product.refresh_from_db()
        self.assertEqual(self.product.selling_price_usd, Decimal("1250.00"))

