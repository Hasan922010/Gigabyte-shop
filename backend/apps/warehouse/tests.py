from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.products.models import Category, Product, ProductSerial
from apps.sales.models import Supplier
from .models import StockBalance, Warehouse, WarehouseDocument

User = get_user_model()


class WarehouseDocumentFlowTests(APITestCase):
    def setUp(self):
        self.warehouse_user = User.objects.create_user(
            username="wh_user", password="StrongPass123!", role=User.Role.WAREHOUSE
        )
        self.wh_main = Warehouse.objects.create(name="Asosiy ombor", is_default=True)
        self.wh_hall = Warehouse.objects.create(name="Savdo zali", is_default=False)
        self.supplier = Supplier.objects.create(full_name="Apple Distri", phone="+998901112233")
        self.category = Category.objects.create(name="Telefonlar")
        self.phone = Product.objects.create(
            name="iPhone 16 Pro",
            sku="IP16P-256",
            barcode="478000000099",
            category=self.category,
            has_serial_number=True,
            cost_price_usd=Decimal("900.00"),
            selling_price_usd=Decimal("1050.00"),
        )

    def test_receipt_and_transfer_with_serials(self):
        self.client.force_authenticate(user=self.warehouse_user)

        # 1. Receipt 2 phones with S/N into Asosiy ombor
        receipt_resp = self.client.post(
            reverse("warehouse-document-list"),
            {
                "doc_number": "IN-2026-0001",
                "doc_type": WarehouseDocument.DocType.RECEIPT,
                "target_warehouse": self.wh_main.id,
                "supplier": self.supplier.id,
                "exchange_rate": "12850.00",
                "items": [
                    {
                        "product": self.phone.id,
                        "quantity": 2,
                        "price_usd": "950.00",
                        "serial_numbers": ["IMEI-001", "IMEI-002"],
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(receipt_resp.status_code, status.HTTP_201_CREATED)
        doc_id = receipt_resp.data["id"]

        with self.captureOnCommitCallbacks(execute=True):
            post_resp = self.client.post(reverse("warehouse-document-post-document", args=[doc_id]))
        self.assertEqual(post_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(post_resp.data["status"], WarehouseDocument.Status.POSTED)

        sb_main = StockBalance.objects.get(warehouse=self.wh_main, product=self.phone)
        self.assertEqual(sb_main.quantity, 2)
        self.assertEqual(ProductSerial.objects.filter(warehouse=self.wh_main, status="IN_STOCK").count(), 2)
        self.supplier.refresh_from_db()
        self.assertEqual(self.supplier.debt_usd, Decimal("1900.00"))

        # 2. Transfer 1 phone to Savdo zali
        transfer_resp = self.client.post(
            reverse("warehouse-document-list"),
            {
                "doc_number": "TR-2026-0001",
                "doc_type": WarehouseDocument.DocType.TRANSFER,
                "source_warehouse": self.wh_main.id,
                "target_warehouse": self.wh_hall.id,
                "items": [
                    {
                        "product": self.phone.id,
                        "quantity": 1,
                        "price_usd": "950.00",
                        "serial_numbers": ["IMEI-001"],
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(transfer_resp.status_code, status.HTTP_201_CREATED)
        with self.captureOnCommitCallbacks(execute=True):
            self.client.post(
                reverse("warehouse-document-post-document", args=[transfer_resp.data["id"]])
            )

        sb_main.refresh_from_db()
        sb_hall = StockBalance.objects.get(warehouse=self.wh_hall, product=self.phone)
        self.assertEqual(sb_main.quantity, 1)
        self.assertEqual(sb_hall.quantity, 1)
        self.assertEqual(ProductSerial.objects.get(serial_number="IMEI-001").warehouse, self.wh_hall)

    def test_initial_balance_updates_cost_selling_price_and_total(self):
        self.client.force_authenticate(user=self.warehouse_user)
        mouse = Product.objects.create(
            name="Logitech G102",
            sku="LG-G102",
            barcode="478000000555",
            category=self.category,
            has_serial_number=False,
            cost_price_usd=Decimal("0.00"),
            selling_price_usd=Decimal("0.00"),
        )
        create_resp = self.client.post(
            reverse("warehouse-document-list"),
            {
                "doc_number": "IB-2026-0001",
                "doc_type": WarehouseDocument.DocType.INITIAL_BALANCE,
                "target_warehouse": self.wh_main.id,
                "exchange_rate": "12850.00",
                "items": [
                    {
                        "product": mouse.id,
                        "quantity": 10,
                        "price_usd": "15.00",
                        "selling_price_usd": "22.00",
                        "serial_numbers": [],
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(create_resp.data["total_amount_usd"], "150.00")

        with self.captureOnCommitCallbacks(execute=True):
            post_resp = self.client.post(
                reverse("warehouse-document-post-document", args=[create_resp.data["id"]])
            )
        self.assertEqual(post_resp.status_code, status.HTTP_200_OK)

        mouse.refresh_from_db()
        self.assertEqual(mouse.cost_price_usd, Decimal("15.00"))
        self.assertEqual(mouse.selling_price_usd, Decimal("22.00"))
        sb = StockBalance.objects.get(warehouse=self.wh_main, product=mouse)
        self.assertEqual(sb.quantity, 10)

    def test_initial_balance_bulk_items_fifo_and_serials(self):
        self.client.force_authenticate(user=self.warehouse_user)
        keyboard = Product.objects.create(
            name="Keychron K2",
            sku="KC-K2",
            barcode="478000000777",
            category=self.category,
            has_serial_number=False,
            cost_price_usd=Decimal("0.00"),
            selling_price_usd=Decimal("0.00"),
        )
        create_resp = self.client.post(
            reverse("warehouse-document-list"),
            {
                "doc_number": "IB-2026-BULK",
                "doc_type": WarehouseDocument.DocType.INITIAL_BALANCE,
                "target_warehouse": self.wh_main.id,
                "exchange_rate": "12850.00",
                "items": [
                    {
                        "product": self.phone.id,
                        "quantity": 2,
                        "price_usd": "880.00",
                        "selling_price_usd": "1020.00",
                        "serial_numbers": ["IB-SN-001", "IB-SN-002"],
                    },
                    {
                        "product": keyboard.id,
                        "quantity": 5,
                        "price_usd": "60.00",
                        "selling_price_usd": "85.00",
                        "serial_numbers": [],
                    },
                ],
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(create_resp.data["total_amount_usd"], "2060.00")

        with self.captureOnCommitCallbacks(execute=True):
            post_resp = self.client.post(
                reverse("warehouse-document-post-document", args=[create_resp.data["id"]])
            )
        self.assertEqual(post_resp.status_code, status.HTTP_200_OK)

        self.assertEqual(
            StockBalance.objects.get(warehouse=self.wh_main, product=self.phone).quantity, 2
        )
        self.assertEqual(
            StockBalance.objects.get(warehouse=self.wh_main, product=keyboard).quantity, 5
        )
        self.assertEqual(
            ProductSerial.objects.filter(
                product=self.phone, serial_number__in=["IB-SN-001", "IB-SN-002"]
            ).count(),
            2,
        )

    def test_initial_balance_validation_rejects_invalid_items(self):
        self.client.force_authenticate(user=self.warehouse_user)

        # Missing target warehouse
        resp_no_wh = self.client.post(
            reverse("warehouse-document-list"),
            {
                "doc_number": "IB-ERR-1",
                "doc_type": WarehouseDocument.DocType.INITIAL_BALANCE,
                "items": [{"product": self.phone.id, "quantity": 1, "price_usd": "10.00"}],
            },
            format="json",
        )
        self.assertEqual(resp_no_wh.status_code, status.HTTP_400_BAD_REQUEST)

        # Zero quantity
        resp_zero = self.client.post(
            reverse("warehouse-document-list"),
            {
                "doc_number": "IB-ERR-2",
                "doc_type": WarehouseDocument.DocType.INITIAL_BALANCE,
                "target_warehouse": self.wh_main.id,
                "items": [{"product": self.phone.id, "quantity": 0, "price_usd": "10.00"}],
            },
            format="json",
        )
        self.assertEqual(resp_zero.status_code, status.HTTP_400_BAD_REQUEST)

        # Negative price
        resp_neg_price = self.client.post(
            reverse("warehouse-document-list"),
            {
                "doc_number": "IB-ERR-3",
                "doc_type": WarehouseDocument.DocType.INITIAL_BALANCE,
                "target_warehouse": self.wh_main.id,
                "items": [{"product": self.phone.id, "quantity": 2, "price_usd": "-5.00"}],
            },
            format="json",
        )
        self.assertEqual(resp_neg_price.status_code, status.HTTP_400_BAD_REQUEST)

        # Duplicate product in same INITIAL_BALANCE document
        resp_dup = self.client.post(
            reverse("warehouse-document-list"),
            {
                "doc_number": "IB-ERR-4",
                "doc_type": WarehouseDocument.DocType.INITIAL_BALANCE,
                "target_warehouse": self.wh_main.id,
                "items": [
                    {"product": self.phone.id, "quantity": 1, "price_usd": "10.00"},
                    {"product": self.phone.id, "quantity": 2, "price_usd": "10.00"},
                ],
            },
            format="json",
        )
        self.assertEqual(resp_dup.status_code, status.HTTP_400_BAD_REQUEST)

    def test_edit_posted_receipt_updates_stock_fifo_serials_cost_and_supplier_debt(self):
        from core.models import AuditLog
        from .models import StockBatch

        self.client.force_authenticate(user=self.warehouse_user)
        other_supplier = Supplier.objects.create(full_name="Other Distri", phone="+998902223344")

        # Create & post initial receipt: 2 phones @ $950 into Asosiy ombor ($1900 debt)
        create_resp = self.client.post(
            reverse("warehouse-document-list"),
            {
                "doc_number": "IN-EDIT-01",
                "doc_type": WarehouseDocument.DocType.RECEIPT,
                "target_warehouse": self.wh_main.id,
                "supplier": self.supplier.id,
                "exchange_rate": "12850.00",
                "items": [
                    {
                        "product": self.phone.id,
                        "quantity": 2,
                        "price_usd": "950.00",
                        "selling_price_usd": "1100.00",
                        "serial_numbers": ["SN-E1", "SN-E2"],
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        doc_id = create_resp.data["id"]
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(
                self.client.post(reverse("warehouse-document-post-document", args=[doc_id])).status_code,
                status.HTTP_200_OK,
            )

        # Edit posted receipt: fix qty 2 -> 3, price $950 -> $900, warehouse -> Savdo zali, supplier -> other_supplier
        with self.captureOnCommitCallbacks(execute=True):
            edit_resp = self.client.put(
                reverse("warehouse-document-detail", args=[doc_id]),
                {
                    "doc_number": "IN-EDIT-01-FIX",
                    "doc_type": WarehouseDocument.DocType.RECEIPT,
                    "target_warehouse": self.wh_hall.id,
                    "supplier": other_supplier.id,
                    "exchange_rate": "12850.00",
                    "items": [
                        {
                            "product": self.phone.id,
                            "quantity": 3,
                            "price_usd": "900.00",
                            "selling_price_usd": "1080.00",
                            "serial_numbers": ["SN-E1", "SN-E2", "SN-E3"],
                        }
                    ],
                },
                format="json",
            )
        self.assertEqual(edit_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(edit_resp.data["doc_number"], "IN-EDIT-01-FIX")
        self.assertEqual(edit_resp.data["total_amount_usd"], "2700.00")

        self.assertEqual(StockBalance.objects.get(warehouse=self.wh_main, product=self.phone).quantity, 0)
        self.assertEqual(StockBalance.objects.get(warehouse=self.wh_hall, product=self.phone).quantity, 3)
        self.assertEqual(
            StockBatch.objects.get(source_document_id=doc_id).unit_cost_usd, Decimal("900.00")
        )
        self.assertEqual(
            ProductSerial.objects.filter(purchase_doc_id=doc_id, warehouse=self.wh_hall).count(), 3
        )
        self.supplier.refresh_from_db()
        other_supplier.refresh_from_db()
        self.phone.refresh_from_db()
        self.assertEqual(self.supplier.debt_usd, Decimal("0.00"))
        self.assertEqual(other_supplier.debt_usd, Decimal("2700.00"))
        self.assertEqual(self.phone.cost_price_usd, Decimal("900.00"))
        self.assertEqual(self.phone.selling_price_usd, Decimal("1080.00"))
        self.assertTrue(
            AuditLog.objects.filter(action="WAREHOUSE_DOCUMENT_EDIT", entity_id=str(doc_id)).exists()
        )

    def test_edit_posted_receipt_blocked_when_consumed_or_paid_and_non_receipt_blocked(self):
        from .models import StockBatch

        self.client.force_authenticate(user=self.warehouse_user)
        mouse = Product.objects.create(
            name="Mouse Edit",
            sku="MS-EDIT",
            barcode="478000999001",
            category=self.category,
            has_serial_number=False,
            cost_price_usd=Decimal("10.00"),
            selling_price_usd=Decimal("15.00"),
        )
        create_resp = self.client.post(
            reverse("warehouse-document-list"),
            {
                "doc_number": "IN-LOCK-01",
                "doc_type": WarehouseDocument.DocType.RECEIPT,
                "target_warehouse": self.wh_main.id,
                "supplier": self.supplier.id,
                "items": [{"product": mouse.id, "quantity": 5, "price_usd": "10.00"}],
            },
            format="json",
        )
        doc_id = create_resp.data["id"]
        self.client.post(reverse("warehouse-document-post-document", args=[doc_id]))

        # Simulate supplier already paid $40 (debt left $10); lowering total to $5 must fail
        Supplier.objects.filter(pk=self.supplier.id).update(debt_usd=Decimal("10.00"))
        paid_err = self.client.put(
            reverse("warehouse-document-detail", args=[doc_id]),
            {
                "doc_number": "IN-LOCK-01",
                "doc_type": WarehouseDocument.DocType.RECEIPT,
                "target_warehouse": self.wh_main.id,
                "supplier": self.supplier.id,
                "items": [{"product": mouse.id, "quantity": 1, "price_usd": "5.00"}],
            },
            format="json",
        )
        self.assertEqual(paid_err.status_code, status.HTTP_400_BAD_REQUEST)

        # Simulate 1 unit sold from batch; editing must fail
        Supplier.objects.filter(pk=self.supplier.id).update(debt_usd=Decimal("50.00"))
        StockBatch.objects.filter(source_document_id=doc_id).update(remaining_qty=4)
        sold_err = self.client.put(
            reverse("warehouse-document-detail", args=[doc_id]),
            {
                "doc_number": "IN-LOCK-01",
                "doc_type": WarehouseDocument.DocType.RECEIPT,
                "target_warehouse": self.wh_main.id,
                "supplier": self.supplier.id,
                "items": [{"product": mouse.id, "quantity": 6, "price_usd": "10.00"}],
            },
            format="json",
        )
        self.assertEqual(sold_err.status_code, status.HTTP_400_BAD_REQUEST)

        # Non-RECEIPT posted doc (SURPLUS) still cannot be edited
        sur = self.client.post(
            reverse("warehouse-document-list"),
            {
                "doc_number": "SUR-LOCK-01",
                "doc_type": WarehouseDocument.DocType.SURPLUS,
                "target_warehouse": self.wh_main.id,
                "items": [{"product": mouse.id, "quantity": 1, "price_usd": "10.00"}],
            },
            format="json",
        )
        self.client.post(reverse("warehouse-document-post-document", args=[sur.data["id"]]))
        sur_err = self.client.put(
            reverse("warehouse-document-detail", args=[sur.data["id"]]),
            {
                "doc_number": "SUR-LOCK-01",
                "doc_type": WarehouseDocument.DocType.SURPLUS,
                "target_warehouse": self.wh_main.id,
                "items": [{"product": mouse.id, "quantity": 2, "price_usd": "10.00"}],
            },
            format="json",
        )
        self.assertEqual(sur_err.status_code, status.HTTP_400_BAD_REQUEST)

