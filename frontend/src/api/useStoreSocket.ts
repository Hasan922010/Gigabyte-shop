import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAppStore } from "../store/useAppStore";

export function useStoreSocket(): void {
  const token = useAppStore((s) => s.accessToken);
  const setShopRate = useAppStore((s) => s.setShopRate);
  const setWsConnected = useAppStore((s) => s.setWsConnected);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!token) {
      setWsConnected(false);
      return;
    }

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${protocol}//${window.location.host}/ws/store/`;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let unmounted = false;

    const connect = () => {
      ws = new WebSocket(url);
      ws.onopen = () => {
        ws?.send(JSON.stringify({ type: "auth", token }));
        setWsConnected(true);
      };
      ws.onclose = () => {
        setWsConnected(false);
        if (!unmounted) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.event === "RATE_UPDATED" && msg.payload?.shop_rate) {
            setShopRate(Number(msg.payload.shop_rate));
            queryClient.invalidateQueries({ queryKey: ["currency"] });
            queryClient.invalidateQueries({ queryKey: ["products"] });
          } else if (msg.event === "STOCK_UPDATED") {
            queryClient.invalidateQueries({ queryKey: ["stock"] });
          } else if (msg.event === "PRICES_UPDATED") {
            queryClient.invalidateQueries({ queryKey: ["products"] });
          }
        } catch {
          // ignore malformed messages
        }
      };
    };

    connect();
    return () => {
      unmounted = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [token, setShopRate, setWsConnected, queryClient]);
}

