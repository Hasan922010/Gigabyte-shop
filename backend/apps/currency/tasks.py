import logging

import httpx
from celery import shared_task

from .services import sync_cbu_usd_rate

logger = logging.getLogger(__name__)


@shared_task(
    bind=True,
    autoretry_for=(httpx.HTTPError, ValueError),
    retry_backoff=True,
    retry_backoff_max=900,
    max_retries=3,
)
def sync_cbu_rate_task(self):
    """Daily 08:30 task to sync USD/UZS rate from CBU API."""
    rate = sync_cbu_usd_rate()
    return {"id": rate.id, "date": rate.date.isoformat(), "cbu_rate": str(rate.cbu_rate)}

