from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from core.views import healthz, readyz

urlpatterns = [
    path("admin/", admin.site.urls),
    path("healthz", healthz, name="healthz"),
    path("readyz", readyz, name="readyz"),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    path("api/v1/", include("apps.users.urls")),
    path("api/v1/currency/", include("apps.currency.urls")),
    path("api/v1/products/", include("apps.products.urls")),
    path("api/v1/warehouse/", include("apps.warehouse.urls")),
    path("api/v1/sales/", include("apps.sales.urls")),
]

