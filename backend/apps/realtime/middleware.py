import re

from channels.db import database_sync_to_async
from channels.middleware import BaseMiddleware
from django.conf import settings
from django.contrib.auth.models import AnonymousUser
from rest_framework_simplejwt.tokens import AccessToken


def _is_origin_allowed(origin: str) -> bool:
    if not origin:
        return True
    if origin in settings.CORS_ALLOWED_ORIGINS:
        return True
    if getattr(settings, "ALLOW_LAN_ACCESS", False):
        pattern = getattr(settings, "LAN_ORIGIN_REGEX", "")
        if pattern and re.match(pattern, origin):
            return True
    return False


@database_sync_to_async
def get_user_from_token(raw_token: str):
    from django.contrib.auth import get_user_model

    User = get_user_model()
    try:
        token = AccessToken(raw_token)
        user_id = token.get("user_id")
        return User.objects.get(id=user_id, is_active=True)
    except Exception:
        return AnonymousUser()


class JWTAuthMiddleware(BaseMiddleware):
    """Validate WebSocket Origin header and authenticate via Authorization Bearer header."""

    async def __call__(self, scope, receive, send):
        headers = dict(scope.get("headers", []))
        origin = headers.get(b"origin", b"").decode("utf-8", errors="ignore").strip()
        if not _is_origin_allowed(origin):
            await send({"type": "websocket.close", "code": 4003})
            return

        raw_token = None
        auth_header = headers.get(b"authorization", b"").decode("utf-8", errors="ignore")
        if auth_header.startswith("Bearer "):
            raw_token = auth_header.split(" ", 1)[1].strip()

        scope["user"] = await get_user_from_token(raw_token) if raw_token else AnonymousUser()
        return await super().__call__(scope, receive, send)
