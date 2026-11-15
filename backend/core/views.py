from django.core.cache import cache
from django.db import connections
from django.http import JsonResponse


def healthz(_request):
    """Liveness probe."""
    return JsonResponse({"status": "ok"})


def readyz(_request):
    """Readiness probe checking PostgreSQL and Redis/cache connectivity."""
    checks = {"database": "ok", "cache": "ok"}
    status_code = 200

    try:
        with connections["default"].cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except Exception as exc:
        checks["database"] = f"error: {exc}"
        status_code = 503

    try:
        cache.set("readyz_ping", "1", timeout=5)
        if cache.get("readyz_ping") != "1":
            raise RuntimeError("cache read mismatch")
    except Exception as exc:
        checks["cache"] = f"error: {exc}"
        status_code = 503

    return JsonResponse({"status": "ok" if status_code == 200 else "degraded", "checks": checks}, status=status_code)

