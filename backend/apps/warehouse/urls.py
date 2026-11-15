from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import StockBalanceListView, WarehouseDocumentViewSet, WarehouseViewSet

router = DefaultRouter()
router.register("warehouses", WarehouseViewSet, basename="warehouse")
router.register("documents", WarehouseDocumentViewSet, basename="warehouse-document")

urlpatterns = [
    path("stock/", StockBalanceListView.as_view(), name="warehouse_stock"),
    path("", include(router.urls)),
]

