from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    CashMovementListCreateView,
    CashShiftListView,
    CloseShiftView,
    CustomerViewSet,
    OpenShiftView,
    SaleViewSet,
    SupplierViewSet,
)

router = DefaultRouter()
router.register("customers", CustomerViewSet, basename="customer")
router.register("suppliers", SupplierViewSet, basename="supplier")
router.register("receipts", SaleViewSet, basename="sale")

urlpatterns = [
    path("shifts/", CashShiftListView.as_view(), name="shift_list"),
    path("shifts/open/", OpenShiftView.as_view(), name="shift_open"),
    path("shifts/<int:pk>/close/", CloseShiftView.as_view(), name="shift_close"),
    path("cash-movements/", CashMovementListCreateView.as_view(), name="cash_movement_list"),
    path("", include(router.urls)),
]

