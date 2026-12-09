import asyncio
import json

from asgiref.testing import ApplicationCommunicator
from channels.layers import get_channel_layer
from django.contrib.auth import get_user_model
from django.test import TransactionTestCase, override_settings
from rest_framework_simplejwt.tokens import AccessToken

from apps.realtime.events import STORE_GROUP_NAME
from config.asgi import application

User = get_user_model()


def _ws_scope(path: str, origin: bytes) -> dict:
    return {
        "type": "websocket",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "scheme": "ws",
        "path": path,
        "raw_path": path.encode(),
        "query_string": b"",
        "headers": [(b"origin", origin)],
        "subprotocols": [],
    }


@override_settings(
    CHANNEL_LAYERS={"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}},
    CORS_ALLOWED_ORIGINS=["http://localhost:5173"],
)
class StoreWebsocketTests(TransactionTestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="ws_user", password="StrongPass123!", role=User.Role.CASHIER
        )

    async def test_websocket_rejects_disallowed_origin(self):
        comm = ApplicationCommunicator(application, _ws_scope("/ws/store/", b"https://evil.example.com"))
        await comm.send_input({"type": "websocket.connect"})
        response = await comm.receive_output(timeout=2)
        self.assertEqual(response["type"], "websocket.close")
        self.assertEqual(response["code"], 4003)
        await comm.wait(timeout=2)

    async def test_websocket_rejects_invalid_jwt_message(self):
        comm = ApplicationCommunicator(application, _ws_scope("/ws/store/", b"http://localhost:5173"))
        await comm.send_input({"type": "websocket.connect"})
        self.assertEqual((await comm.receive_output(timeout=2))["type"], "websocket.accept")
        await comm.send_input(
            {"type": "websocket.receive", "text": json.dumps({"type": "auth", "token": "invalid"})}
        )
        response = await comm.receive_output(timeout=2)
        self.assertEqual(response["type"], "websocket.close")
        self.assertEqual(response["code"], 4001)
        await comm.wait(timeout=2)

    async def test_websocket_authenticates_valid_jwt_and_receives_broadcast(self):
        token = str(AccessToken.for_user(self.user))
        comm = ApplicationCommunicator(application, _ws_scope("/ws/store/", b"http://localhost:5173"))
        await comm.send_input({"type": "websocket.connect"})
        self.assertEqual((await comm.receive_output(timeout=2))["type"], "websocket.accept")
        await comm.send_input(
            {"type": "websocket.receive", "text": json.dumps({"type": "auth", "token": token})}
        )
        layer = get_channel_layer()
        for _ in range(40):
            if layer.groups.get(STORE_GROUP_NAME):
                break
            await asyncio.sleep(0.05)
        self.assertTrue(layer.groups.get(STORE_GROUP_NAME))
        await layer.group_send(STORE_GROUP_NAME, {"type": "store.event", "data": {"event": "ping"}})
        msg = await comm.receive_output(timeout=2)
        self.assertEqual(msg["type"], "websocket.send")
        self.assertEqual(json.loads(msg["text"]), {"event": "ping"})

        await comm.send_input({"type": "websocket.disconnect", "code": 1000})
        await comm.wait(timeout=2)

    @override_settings(ALLOW_LAN_ACCESS=True)
    async def test_websocket_allows_private_lan_origin_when_enabled(self):
        comm = ApplicationCommunicator(application, _ws_scope("/ws/store/", b"http://192.168.0.125:5173"))
        await comm.send_input({"type": "websocket.connect"})
        self.assertEqual((await comm.receive_output(timeout=2))["type"], "websocket.accept")
        await comm.send_input({"type": "websocket.disconnect", "code": 1000})
        await comm.wait(timeout=2)

        # Public external origins remain blocked even when ALLOW_LAN_ACCESS=True
        evil = ApplicationCommunicator(application, _ws_scope("/ws/store/", b"https://evil.example.com"))
        await evil.send_input({"type": "websocket.connect"})
        resp = await evil.receive_output(timeout=2)
        self.assertEqual(resp["type"], "websocket.close")
        self.assertEqual(resp["code"], 4003)
        await evil.wait(timeout=2)
