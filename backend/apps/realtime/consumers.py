from channels.generic.websocket import AsyncJsonWebsocketConsumer

from .events import STORE_GROUP_NAME
from .middleware import get_user_from_token


class StoreConsumer(AsyncJsonWebsocketConsumer):
    """Broadcasts currency rate, stock, and price updates on ws/store/."""

    async def connect(self):
        self._authed = False
        user = self.scope.get("user")
        await self.accept()
        if user and user.is_authenticated:
            self._authed = True
            await self.channel_layer.group_add(STORE_GROUP_NAME, self.channel_name)

    async def receive_json(self, content, **kwargs):
        if self._authed:
            return
        if isinstance(content, dict) and content.get("type") == "auth" and content.get("token"):
            user = await get_user_from_token(str(content["token"]))
            if user and user.is_authenticated:
                self.scope["user"] = user
                self._authed = True
                await self.channel_layer.group_add(STORE_GROUP_NAME, self.channel_name)
                return
        await self.close(code=4001)

    async def disconnect(self, close_code):
        if getattr(self, "_authed", False):
            await self.channel_layer.group_discard(STORE_GROUP_NAME, self.channel_name)

    async def store_event(self, event):
        if getattr(self, "_authed", False):
            await self.send_json(event["data"])

