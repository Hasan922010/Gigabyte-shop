import logging
from decimal import Decimal, InvalidOperation

import httpx
from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone

from apps.realtime.events import broadcast_store_event
from core.models import AuditLog
from .models import CurrencyRate

logger = logging.getLogger(__name__)

CURRENCY_CACHE_KEY = "currency:current_rate"
CURRENCY_CACHE_TTL = 60 * 60 * 24  # 24 hours


def _cache_payload(rate: CurrencyRate) -> dict:
    return {
        "id": rate.id,
        "date": rate.date.isoformat(),
        "cbu_rate": str(rate.cbu_rate),
        "shop_rate": str(rate.shop_rate),
        "source": rate.source,
        "updated_at": rate.created_at.isoformat(),
    }


def _publish_rate_update(rate: CurrencyRate) -> None:
    payload = _cache_payload(rate)
    cache.set(CURRENCY_CACHE_KEY, payload, timeout=CURRENCY_CACHE_TTL)
    broadcast_store_event(
        "RATE_UPDATED",
        {
            "shop_rate": float(rate.shop_rate),
            "cbu_rate": float(rate.cbu_rate),
            "updated_at": rate.created_at.isoformat(),
        },
    )


def get_current_rate() -> dict | None:
    """Return the active USD/UZS rate from Redis cache, falling back to DB."""
    cached = cache.get(CURRENCY_CACHE_KEY)
    if cached is not None:
        return cached

    latest = CurrencyRate.objects.order_by("-date", "-created_at").first()
    if latest is None:
        return None

    payload = _cache_payload(latest)
    cache.set(CURRENCY_CACHE_KEY, payload, timeout=CURRENCY_CACHE_TTL)
    return payload


def set_manual_rate(
    *,
    shop_rate: Decimal,
    user,
    cbu_rate: Decimal | None = None,
    correlation_id: str = "",
) -> CurrencyRate:
    """Persist a manually entered shop rate and broadcast update after commit."""
    today = timezone.localdate()
    latest = CurrencyRate.objects.order_by("-date", "-created_at").first()

    if cbu_rate is None:
        cbu_rate = latest.cbu_rate if latest else shop_rate

    with transaction.atomic():
        rate = CurrencyRate.objects.create(
            date=today,
            cbu_rate=cbu_rate,
            shop_rate=shop_rate,
            source=CurrencyRate.Source.MANUAL,
            created_by=user,
        )
        AuditLog.objects.create(
            user=user,
            action="CURRENCY_MANUAL_UPDATE",
            entity_type="CurrencyRate",
            entity_id=str(rate.id),
            before=_cache_payload(latest) if latest else None,
            after=_cache_payload(rate),
            correlation_id=correlation_id,
        )
        transaction.on_commit(lambda: _publish_rate_update(rate))

    return rate


def fetch_cbu_usd_rate() -> tuple[Decimal, str]:
    """Fetch official USD rate from CBU JSON API."""
    timeout = httpx.Timeout(10.0, connect=3.05)
    with httpx.Client(timeout=timeout) as client:
        response = client.get(settings.CBU_USD_API_URL)
        response.raise_for_status()
        data = response.json()

    if not isinstance(data, list) or not data:
        raise ValueError(f"Unexpected CBU API payload: {data!r}")

    entry = data[0]
    try:
        cbu_rate = Decimal(str(entry["Rate"])).quantize(Decimal("0.01"))
    except (KeyError, InvalidOperation) as exc:
        raise ValueError(f"Invalid Rate field in CBU response: {entry!r}") from exc

    return cbu_rate, str(entry.get("Date", ""))


def sync_cbu_usd_rate() -> CurrencyRate:
    """Fetch today's CBU USD rate and save it idempotently."""
    cbu_rate, _ = fetch_cbu_usd_rate()
    today = timezone.localdate()

    with transaction.atomic():
        existing = CurrencyRate.objects.select_for_update().filter(
            date=today, source=CurrencyRate.Source.API
        ).first()
        latest = CurrencyRate.objects.order_by("-date", "-created_at").first()

        if existing:
            if existing.cbu_rate == cbu_rate:
                return existing
            existing.cbu_rate = cbu_rate
            if settings.CURRENCY_AUTO_SYNC:
                existing.shop_rate = cbu_rate
            existing.save(update_fields=["cbu_rate", "shop_rate"])
            rate = existing
        else:
            shop_rate = (
                cbu_rate
                if (settings.CURRENCY_AUTO_SYNC or latest is None)
                else latest.shop_rate
            )
            rate = CurrencyRate.objects.create(
                date=today,
                cbu_rate=cbu_rate,
                shop_rate=shop_rate,
                source=CurrencyRate.Source.API,
            )

        AuditLog.objects.create(
            action="CURRENCY_CBU_SYNC",
            entity_type="CurrencyRate",
            entity_id=str(rate.id),
            after=_cache_payload(rate),
        )
        transaction.on_commit(lambda: _publish_rate_update(rate))

    logger.info("Synced CBU USD rate: cbu=%s shop=%s", rate.cbu_rate, rate.shop_rate)
    return rate

