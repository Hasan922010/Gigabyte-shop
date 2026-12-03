from django.db import IntegrityError
from django.db.models.deletion import ProtectedError
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.products.models import Category, Product
from apps.sales.models import Customer, Supplier
from apps.users.models import User
from apps.warehouse.models import Warehouse, WarehouseDocument
from core.models import AuditLog
from core.permissions import IsAdmin


def _get_registry():
    return {
        "product": {
            "model": Product,
            "label": "Tovar",
            "title": lambda obj: f"{obj.sku} — {obj.name}",
            "subtitle": lambda obj: f"Narx: ${obj.selling_price_usd}",
            "select_related": ["deleted_by", "category"],
        },
        "category": {
            "model": Category,
            "label": "Kategoriya",
            "title": lambda obj: obj.name,
            "subtitle": lambda obj: f"Kategoriya #{obj.id}",
            "select_related": ["deleted_by"],
        },
        "warehouse_document": {
            "model": WarehouseDocument,
            "label": "Ombor hujjati",
            "title": lambda obj: f"{obj.doc_number} ({obj.get_doc_type_display()})",
            "subtitle": lambda obj: f"Summa: ${obj.total_amount_usd}",
            "select_related": ["deleted_by"],
        },
        "warehouse": {
            "model": Warehouse,
            "label": "Ombor",
            "title": lambda obj: obj.name,
            "subtitle": lambda obj: "Asosiy ombor" if obj.is_default else "Filial ombor",
            "select_related": ["deleted_by"],
        },
        "customer": {
            "model": Customer,
            "label": "Mijoz",
            "title": lambda obj: f"{obj.full_name} ({obj.phone})",
            "subtitle": lambda obj: f"Qarz: {obj.debt_uzs} so'm",
            "select_related": ["deleted_by"],
        },
        "supplier": {
            "model": Supplier,
            "label": "Ta'minotchi",
            "title": lambda obj: f"{obj.full_name} ({obj.phone})",
            "subtitle": lambda obj: f"Qarz: ${obj.debt_usd} / {obj.debt_uzs} so'm",
            "select_related": ["deleted_by"],
        },
        "user": {
            "model": User,
            "label": "Xodim",
            "title": lambda obj: f"{obj.username} ({obj.get_role_display()})",
            "subtitle": lambda obj: f"{obj.first_name} {obj.last_name}".strip() or obj.phone or "—",
            "select_related": ["deleted_by"],
        },
    }


def _resolve_trash_item(entity_type: str, obj_id):
    registry = _get_registry()
    cfg = registry.get(entity_type)
    if not cfg:
        return None, None
    obj = get_object_or_404(cfg["model"].all_objects, pk=obj_id, deleted_at__isnull=False)
    return cfg, obj


class TrashListView(APIView):
    """Admin-only list of all soft-deleted records across the system."""

    permission_classes = [IsAuthenticated, IsAdmin]

    def get(self, request):
        entity_filter = (request.query_params.get("entity_type") or "").strip()
        search = (request.query_params.get("search") or "").strip().lower()
        registry = _get_registry()

        items = []
        for etype, cfg in registry.items():
            if entity_filter and etype != entity_filter:
                continue
            qs = (
                cfg["model"]
                .all_objects.filter(deleted_at__isnull=False)
                .select_related(*cfg["select_related"])
            )
            for obj in qs:
                title = cfg["title"](obj)
                subtitle = cfg["subtitle"](obj)
                if search and search not in title.lower() and search not in subtitle.lower():
                    continue
                items.append(
                    {
                        "entity_type": etype,
                        "entity_label": cfg["label"],
                        "id": obj.pk,
                        "title": title,
                        "subtitle": subtitle,
                        "deleted_at": obj.deleted_at.isoformat() if obj.deleted_at else None,
                        "deleted_by_name": obj.deleted_by.username if obj.deleted_by else None,
                    }
                )

        items.sort(key=lambda x: x["deleted_at"] or "", reverse=True)
        return Response(items)


class TrashRestoreView(APIView):
    """Admin-only endpoint to restore a soft-deleted record from Recycle Bin."""

    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request):
        entity_type = str(request.data.get("entity_type") or "")
        obj_id = request.data.get("id")
        cfg, obj = _resolve_trash_item(entity_type, obj_id)
        if not cfg:
            return Response({"detail": "Noto'g'ri obyekt turi."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            obj.restore()
        except IntegrityError:
            return Response(
                {
                    "detail": (
                        "Shu artikul, shtrix-kod yoki telefon raqamli faol yozuv allaqachon mavjud. "
                        "Avval faol dublikatni o'zgartiring yoki o'chiring."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        AuditLog.objects.create(
            user=request.user,
            action="RESTORE",
            entity_type=entity_type,
            entity_id=str(obj.pk),
            after={"title": cfg["title"](obj)},
        )
        return Response({"detail": f"{cfg['label']} muvaffaqiyatli tiklandi."})


class TrashPermanentDeleteView(APIView):
    """Admin-only endpoint to permanently delete a record from Recycle Bin."""

    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request):
        entity_type = str(request.data.get("entity_type") or "")
        obj_id = request.data.get("id")
        cfg, obj = _resolve_trash_item(entity_type, obj_id)
        if not cfg:
            return Response({"detail": "Noto'g'ri obyekt turi."}, status=status.HTTP_400_BAD_REQUEST)

        title = cfg["title"](obj)
        pk_str = str(obj.pk)
        try:
            obj.hard_delete()
        except ProtectedError:
            return Response(
                {
                    "detail": (
                        "Bu yozuv boshqa hujjatlar yoki savdolarga bog'langanligi sababli "
                        "butunlay o'chirib bo'lmaydi."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        AuditLog.objects.create(
            user=request.user,
            action="PERMANENT_DELETE",
            entity_type=entity_type,
            entity_id=pk_str,
            before={"title": title},
        )
        return Response({"detail": f"{cfg['label']} butunlay o'chirildi."})


class TrashEmptyView(APIView):
    """Admin-only endpoint to permanently delete all unlinked items in Recycle Bin."""

    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request):
        registry = _get_registry()
        deleted_count = 0
        skipped_count = 0

        # Delete child entities before parent entities where possible
        order = ["warehouse_document", "product", "category", "customer", "supplier", "warehouse", "user"]
        for etype in order:
            cfg = registry[etype]
            for obj in cfg["model"].all_objects.filter(deleted_at__isnull=False):
                try:
                    obj.hard_delete()
                    deleted_count += 1
                except ProtectedError:
                    skipped_count += 1

        AuditLog.objects.create(
            user=request.user,
            action="EMPTY_TRASH",
            entity_type="Trash",
            entity_id="all",
            after={"deleted_count": deleted_count, "skipped_count": skipped_count},
        )
        return Response(
            {
                "deleted_count": deleted_count,
                "skipped_count": skipped_count,
                "detail": (
                    f"{deleted_count} ta yozuv butunlay o'chirildi"
                    + (f", {skipped_count} ta bog'langan yozuv saqlab qolindi." if skipped_count else ".")
                ),
            }
        )
