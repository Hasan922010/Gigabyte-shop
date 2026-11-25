from decimal import Decimal
from django.test import TestCase
from rest_framework.test import APIClient

from apps.products.models import Category, Product
from apps.users.models import User


class TrashFlowTests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user(username="admin_trash", password="pw", role=User.Role.ADMIN)
        self.cashier = User.objects.create_user(username="cashier_trash", password="pw", role=User.Role.CASHIER)
        self.cat = Category.objects.create(name="Test Cat")
        self.prod = Product.objects.create(
            name="Test Prod",
            sku="SKU-T1",
            barcode="4780000000011",
            category=self.cat,
            selling_price_usd=Decimal("10.00"),
        )
        self.client = APIClient()

    def test_soft_delete_restore_and_permanent_delete(self):
        self.client.force_authenticate(user=self.admin)

        # Soft delete product via API
        resp = self.client.delete(f"/api/v1/products/items/{self.prod.id}/")
        self.assertEqual(resp.status_code, 204)
        self.assertFalse(Product.objects.filter(id=self.prod.id).exists())
        self.assertTrue(Product.all_objects.filter(id=self.prod.id, deleted_at__isnull=False).exists())

        # Cashier cannot access trash
        self.client.force_authenticate(user=self.cashier)
        self.assertEqual(self.client.get("/api/v1/trash/").status_code, 403)

        # Admin sees it in trash and restores it
        self.client.force_authenticate(user=self.admin)
        list_resp = self.client.get("/api/v1/trash/")
        self.assertEqual(list_resp.status_code, 200)
        self.assertTrue(any(i["entity_type"] == "product" and i["id"] == self.prod.id for i in list_resp.data))

        res_resp = self.client.post(
            "/api/v1/trash/restore/",
            {"entity_type": "product", "id": self.prod.id},
            format="json",
        )
        self.assertEqual(res_resp.status_code, 200)
        self.assertTrue(Product.objects.filter(id=self.prod.id).exists())

        # Soft delete again then permanent delete
        self.client.delete(f"/api/v1/products/items/{self.prod.id}/")
        perm_resp = self.client.post(
            "/api/v1/trash/permanent-delete/",
            {"entity_type": "product", "id": self.prod.id},
            format="json",
        )
        self.assertEqual(perm_resp.status_code, 200)
        self.assertFalse(Product.all_objects.filter(id=self.prod.id).exists())
