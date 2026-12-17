import { getDefaultStore } from "jotai";
import { expect, it, vi } from "vitest";
import { getMarketDataState } from "@/store/marketDataStore";
import { feedHealthAtom } from "@/store/marketFeedHealth";
import { subscriptionKey } from "@/types";
import { MarketDataService } from "./MarketDataService";
import { BINANCE_BTCUSDT_PREVIEW, replaceMarketSymbols } from "./symbols";

class Socket {
  static OPEN = 1;
  static CONNECTING = 0;
  static latest: Socket;
  readyState = 0;
  onerror?: () => void;
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  constructor() { Socket.latest = this; }
  send() {}
  close() { this.readyState = 3; }
}

it("keeps Binance chart failures visible through ticker success until a real candle arrives", async () => {
  vi.stubGlobal("WebSocket", Socket);
  vi.stubGlobal("fetch", async (url: string) => url.includes("ticker")
    ? Response.json([{ symbol: "BTCUSDT", lastPrice: "11" }])
    : Response.json([]));
  const service = new MarketDataService();
  const symbol = BINANCE_BTCUSDT_PREVIEW.id;
  replaceMarketSymbols([BINANCE_BTCUSDT_PREVIEW]);
  const health = () => getDefaultStore().get(feedHealthAtom)[subscriptionKey(symbol, "1m")];
  try {
    service.subscribe({ symbol, timeframe: "2m", channels: ["kline"] });
    Socket.latest.onerror?.();
    service.subscribe({ symbol, channels: ["ticker"] });
    await vi.waitFor(() => expect(getDefaultStore().get(feedHealthAtom)[subscriptionKey(symbol)]?.failed).toBe(false));
    expect(getMarketDataState().connectionStatus).toBe("error");
    expect(health()?.failed).toBe(true);
    Socket.latest.readyState = Socket.OPEN;
    Socket.latest.onopen?.();
    expect(health()?.failed).toBe(true);
    const k = { s: "BTCUSDT", i: "1m", t: 120000, o: "10", h: "12", l: "9", c: "11", v: "2", x: false };
    Socket.latest.onmessage?.({ data: JSON.stringify({ e: "kline", s: k.s, k }) });
    expect(health()?.failed).toBe(false);
    expect(getMarketDataState().connectionStatus).toBe("connected");
    Socket.latest.onerror?.();
    service.unsubscribe(symbol, "2m");
    expect(health()).toBeUndefined();
    expect(getMarketDataState().connectionStatus).toBe("connected");
  } finally {
    service.disconnect();
    vi.unstubAllGlobals();
  }
});
