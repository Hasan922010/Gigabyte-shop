import logging
import uuid
from datetime import datetime, timezone

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

logger = logging.getLogger(__name__)

STORE_GROUP_NAME = "store_updates"


def broadcast_store_event(event: str, payload: dict) -> None:
    """Publish a real-time store event to all connected POS/ERP clients."""
    channel_layer = get_channel_layer()
    if channel_layer is None:
        return

    message = {
        "type": "store.event",
        "data": {
            "event": event,
            "event_id": uuid.uuid4().hex,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "payload": payload,
        },
    }
    try:
        async_to_sync(channel_layer.group_send)(STORE_GROUP_NAME, message)
    except Exception:
        logger.exception("Failed to broadcast store event %s", event)

