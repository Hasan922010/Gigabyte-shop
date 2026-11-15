from django.urls import path

from .views import CurrentRateView, ManualRateCreateView, RateHistoryListView, SyncCbuNowView

urlpatterns = [
    path("current/", CurrentRateView.as_view(), name="currency_current"),
    path("manual/", ManualRateCreateView.as_view(), name="currency_manual"),
    path("sync/", SyncCbuNowView.as_view(), name="currency_sync"),
    path("history/", RateHistoryListView.as_view(), name="currency_history"),
]

