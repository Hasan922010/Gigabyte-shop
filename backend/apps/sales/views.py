from rest_framework import generics, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import IsAdmin, IsAnyRole, IsCashierOrAdmin
from .models import CashMovement, CashShift, Customer, DebtLedger, Sale, Supplier
from .serializers import (
    CashMovementSerializer,
    CashShiftSerializer,
    CloseShiftInputSerializer,
    CreateCashMovementSerializer,
    CreateSaleInputSerializer,
    CustomerSerializer,
    DebtLedgerSerializer,
    OpenShiftInputSerializer,
    PayDebtInputSerializer,
    ReturnSaleInputSerializer,
    SaleSerializer,
    SupplierSerializer,
    SupplierSettleSerializer,
)
from .services import (
    close_shift,
    create_cash_movement,
    create_sale,
    open_shift,
    pay_customer_debt,
    return_sale,
    settle_supplier_debt,
)


class CustomerViewSet(viewsets.ModelViewSet):
    queryset = Customer.objects.all()
    serializer_class = CustomerSerializer
    permission_classes = [IsCashierOrAdmin]
    required_tabs = ("counterparties", "pos", "finance", "reports", "dashboard")
    search_fields = ["full_name", "phone"]

    def perform_destroy(self, instance):
        instance.soft_delete(user=self.request.user)

    @action(detail=True, methods=["post"], url_path="pay-debt")
    def pay_debt(self, request, pk=None):
        serializer = PayDebtInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        customer = pay_customer_debt(
            customer_id=pk,
            amount_uzs=serializer.validated_data["amount_uzs"],
            payment_method=serializer.validated_data["payment_method"],
            user=request.user,
            correlation_id=getattr(request, "correlation_id", ""),
        )
        return Response(CustomerSerializer(customer).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["get"], url_path="debt-history")
    def debt_history(self, request, pk=None):
        entries = DebtLedger.objects.filter(customer_id=pk)
        return Response(DebtLedgerSerializer(entries, many=True).data)

    @action(detail=True, methods=["get"], url_path="history")
    def history(self, request, pk=None):
        """Return combined sales and debt ledger history for a customer."""
        customer = self.get_object()
        rows = []
        for sale in Sale.objects.filter(customer=customer).select_related("cashier"):
            rows.append(
                {
                    "id": f"sale-{sale.id}",
                    "date": sale.created_at.isoformat(),
                    "kind": sale.status,
                    "doc_number": sale.receipt_number,
                    "amount_uzs": str(sale.total_uzs),
                    "debt_uzs": str(sale.debt_uzs),
                    "note": f"Kassir: {sale.cashier.username}" if sale.cashier else "",
                }
            )
        for entry in DebtLedger.objects.filter(customer=customer).select_related("created_by", "sale"):
            rows.append(
                {
                    "id": f"debt-{entry.id}",
                    "date": entry.created_at.isoformat(),
                    "kind": entry.entry_type,
                    "doc_number": entry.sale.receipt_number if entry.sale else "—",
                    "amount_uzs": str(entry.amount_uzs),
                    "debt_uzs": str(entry.amount_uzs),
                    "note": f"To'lov turi: {entry.payment_method}" if entry.payment_method else "",
                }
            )
        rows.sort(key=lambda r: r["date"], reverse=True)
        return Response(rows)


class SupplierViewSet(viewsets.ModelViewSet):
    queryset = Supplier.objects.all()
    serializer_class = SupplierSerializer
    required_tabs = ("counterparties", "warehouse", "finance", "reports")
    search_fields = ["full_name", "phone"]

    def get_permissions(self):
        if self.request.method in ("GET", "HEAD", "OPTIONS") or self.action == "create":
            return [IsAnyRole()]
        if self.action == "destroy":
            return [IsAdmin()]
        return [IsCashierOrAdmin()]

    def perform_destroy(self, instance):
        instance.soft_delete(user=self.request.user)

    @action(detail=True, methods=["post"], url_path="settle")
    def settle(self, request, pk=None):
        serializer = SupplierSettleSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        supplier = settle_supplier_debt(
            supplier_id=pk,
            direction=serializer.validated_data["direction"],
            amount_uzs=serializer.validated_data["amount_uzs"],
            amount_usd=serializer.validated_data["amount_usd"],
            user=request.user,
            correlation_id=getattr(request, "correlation_id", ""),
        )
        return Response(SupplierSerializer(supplier).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["get"], url_path="history")
    def history(self, request, pk=None):
        """Return warehouse documents and settlement audit entries linked to this supplier."""
        from core.models import AuditLog
        from apps.warehouse.models import WarehouseDocument

        supplier = self.get_object()
        can_view_wholesale = request.user.is_superuser or getattr(request.user, "role", None) in (
            "ADMIN",
            "WAREHOUSE",
        )
        rows = []
        if can_view_wholesale:
            docs = (
                WarehouseDocument.objects.filter(
                    supplier=supplier,
                    status=WarehouseDocument.Status.POSTED,
                )
                .select_related("source_warehouse", "target_warehouse", "created_by")
                .order_by("-created_at")
            )
            rows.extend(
                {
                    "id": f"doc-{doc.id}",
                    "date": doc.created_at.isoformat(),
                    "kind": doc.doc_type,
                    "status": doc.status,
                    "doc_number": doc.doc_number,
                    "amount_usd": str(doc.total_amount_usd),
                    "warehouse": doc.target_warehouse.name if doc.target_warehouse else "—",
                    "note": doc.created_by.username if doc.created_by else "",
                }
                for doc in docs
            )
        settle_logs = (
            AuditLog.objects.filter(
                entity_type="Supplier",
                entity_id=str(supplier.id),
                action__in=["SUPPLIER_PAY", "SUPPLIER_ACCRUE"],
            )
            .select_related("user")
            .order_by("-created_at")
        )
        for log in settle_logs:
            after = log.after or {}
            amt_uzs = after.get("amount_uzs", "0")
            amt_usd = after.get("amount_usd", "0")
            rows.append(
                {
                    "id": f"audit-{log.id}",
                    "date": log.created_at.isoformat(),
                    "kind": log.action,
                    "status": "POSTED",
                    "doc_number": f"HISOB-{log.id}",
                    "amount_usd": str(amt_usd),
                    "amount_uzs": str(amt_uzs),
                    "warehouse": "Kassa",
                    "note": f"UZS: {amt_uzs} ({log.user.username if log.user else ''})",
                }
            )
        rows.sort(key=lambda r: r["date"], reverse=True)
        return Response(rows)


class CashShiftListView(generics.ListAPIView):
    queryset = CashShift.objects.select_related("cashier").all()
    serializer_class = CashShiftSerializer
    permission_classes = [IsCashierOrAdmin]
    required_tabs = ("pos", "finance", "dashboard")
    filterset_fields = ["status", "cashier"]


class OpenShiftView(APIView):
    permission_classes = [IsCashierOrAdmin]
    required_tabs = ("pos", "finance")

    def post(self, request):
        serializer = OpenShiftInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        shift = open_shift(
            cashier=request.user,
            opening_cash_uzs=serializer.validated_data["opening_cash_uzs"],
        )
        return Response(CashShiftSerializer(shift).data, status=status.HTTP_201_CREATED)


class CloseShiftView(APIView):
    permission_classes = [IsCashierOrAdmin]
    required_tabs = ("pos", "finance")

    def post(self, request, pk):
        serializer = CloseShiftInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        shift = close_shift(
            shift_id=pk,
            cashier=request.user,
            closing_cash_uzs=serializer.validated_data["closing_cash_uzs"],
        )
        return Response(CashShiftSerializer(shift).data, status=status.HTTP_200_OK)


class SaleViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = (
        Sale.objects.select_related("warehouse", "customer", "cashier", "shift")
        .prefetch_related("items__product", "items__serial_number")
        .all()
    )
    serializer_class = SaleSerializer
    permission_classes = [IsCashierOrAdmin]
    required_tabs = ("pos", "finance", "reports", "dashboard")
    filterset_fields = ["status", "warehouse", "cashier", "customer"]
    search_fields = ["receipt_number", "customer__full_name", "customer__phone"]

    def create(self, request):
        serializer = CreateSaleInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        idempotency_key = request.headers.get("Idempotency-Key") or None
        sale = create_sale(
            **serializer.validated_data,
            cashier=request.user,
            idempotency_key=idempotency_key,
            correlation_id=getattr(request, "correlation_id", ""),
        )
        return Response(self.get_serializer(sale).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="return")
    def return_receipt(self, request, pk=None):
        input_serializer = ReturnSaleInputSerializer(data=request.data or {})
        input_serializer.is_valid(raise_exception=True)
        sale = return_sale(
            sale_id=pk,
            user=request.user,
            items=input_serializer.validated_data.get("items") or None,
            correlation_id=getattr(request, "correlation_id", ""),
        )
        return Response(self.get_serializer(sale).data, status=status.HTTP_200_OK)


class CashMovementListCreateView(generics.ListCreateAPIView):
    queryset = CashMovement.objects.select_related("created_by", "shift", "sale").all()
    serializer_class = CashMovementSerializer
    permission_classes = [IsCashierOrAdmin]
    required_tabs = ("finance", "pos", "dashboard")
    filterset_fields = ["shift", "movement_type"]

    def create(self, request, *args, **kwargs):
        serializer = CreateCashMovementSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        mv = create_cash_movement(
            **serializer.validated_data,
            user=request.user,
            correlation_id=getattr(request, "correlation_id", ""),
        )
        return Response(CashMovementSerializer(mv).data, status=status.HTTP_201_CREATED)

