from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from core.trash import (
    TrashEmptyView,
    TrashListView,
    TrashPermanentDeleteView,
    TrashRestoreView,
)
from core.views import healthz, readyz

urlpatterns = [
    path("admin/", admin.site.urls),
    path("healthz", healthz, name="healthz"),
    path("readyz", readyz, name="readyz"),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    path("api/v1/", include("apps.users.urls")),
    path("api/v1/trash/", TrashListView.as_view(), name="trash-list"),
    path("api/v1/trash/restore/", TrashRestoreView.as_view(), name="trash-restore"),
    path("api/v1/trash/permanent-delete/", TrashPermanentDeleteView.as_view(), name="trash-permanent-delete"),
    path("api/v1/trash/empty/", TrashEmptyView.as_view(), name="trash-empty"),
    path("api/v1/currency/", include("apps.currency.urls")),
    path("api/v1/products/", include("apps.products.urls")),
    path("api/v1/warehouse/", include("apps.warehouse.urls")),
    path("api/v1/sales/", include("apps.sales.urls")),
]

