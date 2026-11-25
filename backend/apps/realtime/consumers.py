import asyncio

from channels.generic.websocket import AsyncJsonWebsocketConsumer

from .events import STORE_GROUP_NAME
from .middleware import get_user_from_token

AUTH_TIMEOUT_SECONDS = 5.0


class StoreConsumer(AsyncJsonWebsocketConsumer):
    """Broadcasts currency rate, stock, and price updates on ws/store/."""

    async def connect(self):
        self._authed = False
        self._auth_timeout_task: asyncio.Task | None = None
        user = self.scope.get("user")
        await self.accept()
        if user and user.is_authenticated:
            self._authed = True
            await self.channel_layer.group_add(STORE_GROUP_NAME, self.channel_name)
        else:
            self._auth_timeout_task = asyncio.create_task(self._enforce_auth_timeout())

    async def _enforce_auth_timeout(self):
        try:
            await asyncio.sleep(AUTH_TIMEOUT_SECONDS)
            if not self._authed:
                await self.close(code=4001)
        except asyncio.CancelledError:
            return

    async def receive_json(self, content, **kwargs):
        if self._authed:
            return
        if isinstance(content, dict) and content.get("type") == "auth" and content.get("token"):
            user = await get_user_from_token(str(content["token"]))
            if user and user.is_authenticated:
                self.scope["user"] = user
                self._authed = True
                if self._auth_timeout_task:
                    self._auth_timeout_task.cancel()
                    self._auth_timeout_task = None
                await self.channel_layer.group_add(STORE_GROUP_NAME, self.channel_name)
                return
        await self.close(code=4001)

    async def disconnect(self, close_code):
        if getattr(self, "_auth_timeout_task", None):
            self._auth_timeout_task.cancel()
            self._auth_timeout_task = None
        if getattr(self, "_authed", False):
            await self.channel_layer.group_discard(STORE_GROUP_NAME, self.channel_name)

    async def store_event(self, event):
        if getattr(self, "_authed", False):
            await self.send_json(event["data"])
