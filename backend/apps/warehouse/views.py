from rest_framework import generics, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.permissions import IsAdmin, IsWarehouseOrAdmin
from .models import StockBalance, Warehouse, WarehouseDocument
from .serializers import (
    StockBalanceSerializer,
    WarehouseDocumentSerializer,
    WarehouseSerializer,
)
from .services import post_warehouse_document, update_posted_receipt_document


class WarehouseViewSet(viewsets.ModelViewSet):
    queryset = Warehouse.objects.all()
    serializer_class = WarehouseSerializer

    def get_permissions(self):
        if self.request.method in ("GET", "HEAD", "OPTIONS"):
            return [IsAuthenticated()]
        return [IsAdmin()]

    def perform_destroy(self, instance):
        instance.soft_delete(user=self.request.user)


class StockBalanceListView(generics.ListAPIView):
    queryset = StockBalance.objects.select_related("warehouse", "product").all()
    serializer_class = StockBalanceSerializer
    permission_classes = [IsAuthenticated]
    filterset_fields = ["warehouse", "product"]
    search_fields = ["product__name", "product__sku", "product__barcode"]


class WarehouseDocumentViewSet(viewsets.ModelViewSet):
    queryset = (
        WarehouseDocument.objects.select_related(
            "source_warehouse", "target_warehouse", "supplier", "created_by"
        )
        .prefetch_related("items__product")
        .all()
    )
    serializer_class = WarehouseDocumentSerializer
    permission_classes = [IsWarehouseOrAdmin]
    required_tabs = ("warehouse", "reports")
    filterset_fields = ["doc_type", "status", "source_warehouse", "target_warehouse"]
    search_fields = ["doc_number"]

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    def update(self, request, *args, **kwargs):
        doc = self.get_object()
        if doc.status == WarehouseDocument.Status.DRAFT:
            return super().update(request, *args, **kwargs)
        if (
            doc.status == WarehouseDocument.Status.POSTED
            and doc.doc_type == WarehouseDocument.DocType.RECEIPT
        ):
            serializer = self.get_serializer(
                doc, data=request.data, partial=kwargs.get("partial", False)
            )
            serializer.is_valid(raise_exception=True)
            updated = update_posted_receipt_document(
                doc_id=doc.id,
                validated_data=serializer.validated_data,
                user=request.user,
                correlation_id=getattr(request, "correlation_id", ""),
            )
            return Response(self.get_serializer(updated).data, status=status.HTTP_200_OK)
        return Response(
            {
                "error": {
                    "code": "CANNOT_EDIT_POSTED",
                    "message": "Faqat DRAFT yoki tasdiqlangan Tovar kirim hujjatini tahrirlash mumkin.",
                }
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    def destroy(self, request, *args, **kwargs):
        doc = self.get_object()
        if doc.status != WarehouseDocument.Status.DRAFT:
            return Response(
                {"error": {"code": "CANNOT_DELETE_POSTED", "message": "Faqat DRAFT hujjatni o'chirish mumkin."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        doc.soft_delete(user=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"], url_path="post")
    def post_document(self, request, pk=None):
        doc = post_warehouse_document(
            doc_id=pk,
            user=request.user,
            correlation_id=getattr(request, "correlation_id", ""),
        )
        return Response(self.get_serializer(doc).data, status=status.HTTP_200_OK)

