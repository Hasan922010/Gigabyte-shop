from django.contrib import admin

from .models import StockBalance, Warehouse, WarehouseDocument, WarehouseDocumentItem


class WarehouseDocumentItemInline(admin.TabularInline):
    model = WarehouseDocumentItem
    extra = 0


@admin.register(Warehouse)
class WarehouseAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "is_default")


@admin.register(StockBalance)
class StockBalanceAdmin(admin.ModelAdmin):
    list_display = ("warehouse", "product", "quantity")
    list_filter = ("warehouse",)
    search_fields = ("product__sku", "product__name")


@admin.register(WarehouseDocument)
class WarehouseDocumentAdmin(admin.ModelAdmin):
    list_display = ("doc_number", "doc_type", "status", "source_warehouse", "target_warehouse", "posted_at")
    list_filter = ("doc_type", "status")
    search_fields = ("doc_number",)
    inlines = [WarehouseDocumentItemInline]

