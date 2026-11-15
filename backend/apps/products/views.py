from django.shortcuts import get_object_or_404
from rest_framework import generics, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import IsAdmin, IsWarehouseOrAdmin
from .models import Category, Product, ProductSerial
from .serializers import (
    BulkPriceSetSerializer,
    CategorySerializer,
    ProductAdminSerializer,
    ProductPOSSerializer,
    ProductSerialSerializer,
    get_shop_rate_for_context,
)
from .services import bulk_set_prices


class CategoryViewSet(viewsets.ModelViewSet):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    search_fields = ["name"]

    def get_permissions(self):
        if self.request.method in ("GET", "HEAD", "OPTIONS"):
            return [IsAuthenticated()]
        return [IsWarehouseOrAdmin()]


class ProductViewSet(viewsets.ModelViewSet):
    queryset = Product.objects.select_related("category").all()
    filterset_fields = ["category", "has_serial_number", "is_active"]
    search_fields = ["name", "sku", "barcode"]
    ordering_fields = ["name", "selling_price_usd", "created_at"]

    def get_permissions(self):
        if self.request.method in ("GET", "HEAD", "OPTIONS"):
            return [IsAuthenticated()]
        return [IsWarehouseOrAdmin()]

    def get_serializer_class(self):
        user = self.request.user
        if user.is_superuser or getattr(user, "role", None) in ("ADMIN", "WAREHOUSE"):
            return ProductAdminSerializer
        return ProductPOSSerializer

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["shop_rate"] = get_shop_rate_for_context()
        return ctx

    @action(detail=False, methods=["get"], url_path="by-barcode/(?P<barcode>[^/.]+)")
    def by_barcode(self, request, barcode=None):
        product = get_object_or_404(self.get_queryset(), barcode=barcode, is_active=True)
        serializer = self.get_serializer(product)
        return Response(serializer.data)

    @action(detail=True, methods=["get"], url_path="movements")
    def movements(self, request, pk=None):
        """Return combined warehouse document and sale movement history for a product."""
        from apps.sales.models import SaleItem
        from apps.warehouse.models import WarehouseDocument, WarehouseDocumentItem

        product = self.get_object()
        rows = []

        doc_items = (
            WarehouseDocumentItem.objects.filter(
                product=product, document__status=WarehouseDocument.Status.POSTED
            )
            .select_related(
                "document",
                "document__source_warehouse",
                "document__target_warehouse",
                "document__supplier",
            )
            .only(
                "id",
                "quantity",
                "price_usd",
                "document__id",
                "document__created_at",
                "document__doc_type",
                "document__doc_number",
                "document__source_warehouse__name",
                "document__target_warehouse__name",
                "document__supplier__full_name",
            )
            .order_by("-document__created_at")[:200]
        )
        for item in doc_items:
            doc = item.document
            if doc.doc_type == WarehouseDocument.DocType.WRITE_OFF:
                qty_change = -item.quantity
            else:
                qty_change = item.quantity
            wh_parts = [
                w.name
                for w in (doc.source_warehouse, doc.target_warehouse)
                if w is not None
            ]
            rows.append(
                {
                    "id": f"doc-{item.id}",
                    "date": doc.created_at.isoformat(),
                    "source": "WAREHOUSE",
                    "doc_type": doc.doc_type,
                    "doc_number": doc.doc_number,
                    "warehouse": " → ".join(wh_parts) if wh_parts else "—",
                    "counterparty": doc.supplier.full_name if doc.supplier else "—",
                    "quantity_change": qty_change,
                    "price_usd": str(item.price_usd),
                    "price_uzs": None,
                }
            )

        sale_items = (
            SaleItem.objects.filter(product=product)
            .select_related("sale", "sale__warehouse", "sale__customer")
            .only(
                "id",
                "quantity",
                "price_usd",
                "price_uzs",
                "sale__id",
                "sale__created_at",
                "sale__status",
                "sale__receipt_number",
                "sale__warehouse__name",
                "sale__customer__full_name",
            )
            .order_by("-sale__created_at")[:200]
        )
        for item in sale_items:
            sale = item.sale
            is_returned = sale.status == "RETURNED"
            rows.append(
                {
                    "id": f"sale-{item.id}",
                    "date": sale.created_at.isoformat(),
                    "source": "SALE",
                    "doc_type": sale.status,
                    "doc_number": sale.receipt_number,
                    "warehouse": sale.warehouse.name if sale.warehouse else "—",
                    "counterparty": sale.customer.full_name if sale.customer else "Chakana mijoz",
                    "quantity_change": item.quantity if is_returned else -item.quantity,
                    "price_usd": str(item.price_usd),
                    "price_uzs": str(item.price_uzs),
                }
            )

        rows.sort(key=lambda r: r["date"], reverse=True)
        return Response(rows)


class BulkPriceSetView(APIView):
    """Admin-only bulk price-setting document endpoint."""

    permission_classes = [IsAdmin]

    def post(self, request):
        serializer = BulkPriceSetSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            products = bulk_set_prices(
                items=serializer.validated_data["items"],
                user=request.user,
                correlation_id=getattr(request, "correlation_id", ""),
            )
        except ValueError as exc:
            return Response(
                {"error": {"code": "PRODUCT_NOT_FOUND", "message": str(exc)}},
                status=status.HTTP_404_NOT_FOUND,
            )

        out = ProductAdminSerializer(
            products, many=True, context={"shop_rate": get_shop_rate_for_context()}
        )
        return Response({"updated": len(products), "products": out.data}, status=status.HTTP_200_OK)


class ProductSerialListView(generics.ListAPIView):
    queryset = ProductSerial.objects.select_related("product", "warehouse", "purchase_doc").all()
    serializer_class = ProductSerialSerializer
    permission_classes = [IsAuthenticated]
    filterset_fields = ["product", "warehouse", "status"]
    search_fields = ["serial_number", "product__sku", "product__name"]

