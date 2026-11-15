from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import BulkPriceSetView, CategoryViewSet, ProductSerialListView, ProductViewSet

router = DefaultRouter()
router.register("categories", CategoryViewSet, basename="category")
router.register("items", ProductViewSet, basename="product")

urlpatterns = [
    path("price-set/", BulkPriceSetView.as_view(), name="product_price_set"),
    path("serials/", ProductSerialListView.as_view(), name="product_serials"),
    path("", include(router.urls)),
]

