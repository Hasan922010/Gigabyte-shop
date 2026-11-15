import os

from celery import Celery
from celery.schedules import crontab

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

app = Celery("gigabayte")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()

app.conf.beat_schedule = {
    "sync-cbu-usd-rate-daily": {
        "task": "apps.currency.tasks.sync_cbu_rate_task",
        "schedule": crontab(hour=8, minute=30),
    },
}

