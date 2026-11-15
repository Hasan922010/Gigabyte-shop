from django.contrib import admin

from .models import CashMovement, CashShift, Customer, DebtLedger, Sale, SaleItem


class SaleItemInline(admin.TabularInline):
    model = SaleItem
    extra = 0


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = ("full_name", "phone", "debt_uzs", "debt_usd")
    search_fields = ("full_name", "phone")


@admin.register(CashShift)
class CashShiftAdmin(admin.ModelAdmin):
    list_display = ("id", "cashier", "status", "opened_at", "closed_at", "opening_cash_uzs", "closing_cash_uzs")
    list_filter = ("status",)


@admin.register(Sale)
class SaleAdmin(admin.ModelAdmin):
    list_display = ("receipt_number", "warehouse", "cashier", "total_uzs", "debt_uzs", "status", "created_at")
    list_filter = ("status", "warehouse")
    search_fields = ("receipt_number",)
    inlines = [SaleItemInline]


admin.site.register(DebtLedger)
admin.site.register(CashMovement)

