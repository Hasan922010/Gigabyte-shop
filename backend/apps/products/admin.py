from django.contrib import admin

from .models import Category, Product, ProductSerial


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "parent")
    search_fields = ("name",)


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ("sku", "name", "barcode", "category", "selling_price_usd", "has_serial_number", "is_active")
    list_filter = ("category", "has_serial_number", "is_active")
    search_fields = ("sku", "name", "barcode")


@admin.register(ProductSerial)
class ProductSerialAdmin(admin.ModelAdmin):
    list_display = ("serial_number", "product", "warehouse", "status", "created_at")
    list_filter = ("status", "warehouse")
    search_fields = ("serial_number", "product__sku", "product__name")

