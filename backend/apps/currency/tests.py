from decimal import Decimal
from unittest.mock import MagicMock, patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import CurrencyRate
from .services import CURRENCY_CACHE_KEY, sync_cbu_usd_rate

User = get_user_model()


class CurrencyTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_user(
            username="admin_curr", password="StrongPass123!", role=User.Role.ADMIN
        )
        self.cashier = User.objects.create_user(
            username="cashier_curr", password="StrongPass123!", role=User.Role.CASHIER
        )

    def test_manual_rate_admin_only_and_cached(self):
        self.client.force_authenticate(user=self.cashier)
        forbidden = self.client.post(
            reverse("currency_manual"), {"shop_rate": "12850.00"}, format="json"
        )
        self.assertEqual(forbidden.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.admin)
        with self.captureOnCommitCallbacks(execute=True):
            created = self.client.post(
                reverse("currency_manual"), {"shop_rate": "12850.00"}, format="json"
            )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Decimal(created.data["shop_rate"]), Decimal("12850.00"))
        self.assertIsNotNone(cache.get(CURRENCY_CACHE_KEY))

        current = self.client.get(reverse("currency_current"))
        self.assertEqual(current.status_code, status.HTTP_200_OK)
        self.assertEqual(current.data["shop_rate"], "12850.00")

    @patch("apps.currency.services.httpx.Client")
    def test_cbu_sync_idempotent_per_day(self, mock_client_cls):
        mock_response = MagicMock()
        mock_response.json.return_value = [{"Ccy": "USD", "Rate": "12790.50", "Date": "13.11.2026"}]
        mock_client = mock_client_cls.return_value.__enter__.return_value
        mock_client.get.return_value = mock_response

        rate1 = sync_cbu_usd_rate()
        rate2 = sync_cbu_usd_rate()

        self.assertEqual(rate1.id, rate2.id)
        self.assertEqual(rate1.cbu_rate, Decimal("12790.50"))
        self.assertEqual(CurrencyRate.objects.filter(source=CurrencyRate.Source.API).count(), 1)

