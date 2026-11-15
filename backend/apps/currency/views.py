from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import IsAdmin
from .models import CurrencyRate
from .serializers import CurrencyRateSerializer, ManualRateInputSerializer
from .services import get_current_rate, set_manual_rate, sync_cbu_usd_rate


class CurrentRateView(APIView):
    """Return current active USD/UZS rate (Redis-cached)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        data = get_current_rate()
        if data is None:
            return Response(
                {"error": {"code": "RATE_NOT_SET", "message": "Valyuta kursi hali kiritilmagan"}},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response(data)


class ManualRateCreateView(APIView):
    """Admin-only endpoint to set shop USD rate manually."""

    permission_classes = [IsAdmin]

    def post(self, request):
        serializer = ManualRateInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        rate = set_manual_rate(
            shop_rate=serializer.validated_data["shop_rate"],
            cbu_rate=serializer.validated_data.get("cbu_rate"),
            user=request.user,
            correlation_id=getattr(request, "correlation_id", ""),
        )
        return Response(CurrencyRateSerializer(rate).data, status=status.HTTP_201_CREATED)


class SyncCbuNowView(APIView):
    """Admin-only endpoint to trigger immediate CBU rate sync."""

    permission_classes = [IsAdmin]

    def post(self, request):
        rate = sync_cbu_usd_rate()
        return Response(CurrencyRateSerializer(rate).data, status=status.HTTP_200_OK)


class RateHistoryListView(generics.ListAPIView):
    """List historical exchange rates."""

    queryset = CurrencyRate.objects.select_related("created_by").all()
    serializer_class = CurrencyRateSerializer
    permission_classes = [IsAuthenticated]
    filterset_fields = ["date", "source"]

