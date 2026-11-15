from django.contrib import admin

from .models import CurrencyRate


@admin.register(CurrencyRate)
class CurrencyRateAdmin(admin.ModelAdmin):
    list_display = ("date", "shop_rate", "cbu_rate", "source", "created_by", "created_at")
    list_filter = ("source", "date")
    ordering = ("-date", "-created_at")

