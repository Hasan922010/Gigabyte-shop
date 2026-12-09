import re
import uuid

from django.conf import settings
from django.http import HttpResponseBadRequest

_CORRELATION_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_LAN_HOST_RE = re.compile(getattr(settings, "LAN_HOST_REGEX", r"^$"))


def _is_valid_lan_host(raw_host: str) -> bool:
    host = raw_host.split(":", 1)[0].strip().lower()
    if not host:
        return False
    explicit = [h.lower() for h in getattr(settings, "EXPLICIT_ALLOWED_HOSTS", [])]
    if host in explicit or "testserver" == host:
        return True
    return bool(_LAN_HOST_RE.match(host))


class CorrelationIdMiddleware:
    """Validate Host under ALLOW_LAN_ACCESS and attach a sanitized correlation ID."""

    HEADER_NAME = "HTTP_X_CORRELATION_ID"
    RESPONSE_HEADER = "X-Correlation-ID"

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        # Reject non-LAN arbitrary Host headers when ALLOW_LAN_ACCESS adds "*" to ALLOWED_HOSTS.
        if getattr(settings, "ALLOW_LAN_ACCESS", False):
            raw_host = request.META.get("HTTP_HOST", "")
            if raw_host and not _is_valid_lan_host(raw_host):
                return HttpResponseBadRequest("Invalid Host header.")

        raw_cid = str(request.META.get(self.HEADER_NAME) or "").strip()
        correlation_id = raw_cid if _CORRELATION_ID_RE.match(raw_cid) else uuid.uuid4().hex
        request.correlation_id = correlation_id
        response = self.get_response(request)
        response[self.RESPONSE_HEADER] = correlation_id
        return response

