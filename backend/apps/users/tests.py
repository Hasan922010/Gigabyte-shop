from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

User = get_user_model()


class UsersRBACTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="admin1", password="StrongPass123!", role=User.Role.ADMIN
        )
        self.cashier = User.objects.create_user(
            username="cashier1", password="StrongPass123!", role=User.Role.CASHIER
        )

    def test_login_and_me(self):
        resp = self.client.post(
            reverse("token_obtain_pair"),
            {"username": "cashier1", "password": "StrongPass123!"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIn("access", resp.data)
        self.assertEqual(resp.data["user"]["role"], User.Role.CASHIER)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")
        me_resp = self.client.get(reverse("auth_me"))
        self.assertEqual(me_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(me_resp.data["username"], "cashier1")

    def test_cashier_cannot_manage_users(self):
        self.client.force_authenticate(user=self.cashier)
        resp = self.client.get(reverse("user-list"))
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_can_list_users(self):
        self.client.force_authenticate(user=self.admin)
        resp = self.client.get(reverse("user-list"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

