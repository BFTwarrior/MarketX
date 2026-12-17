import { recordFeedHealth } from "@/store/marketFeedHealth";
import { subscriptionKey, type ConnectionStatus, type MarketDataListener, type Timeframe } from "@/types";

type Channel = "quotes" | "candles";

/** Combine independent transports only after updating each active candle feed. */
export class BinanceHealth {
  private readonly quotes = new Set<string>();
  private readonly candles = new Map<string, { symbol: string; timeframe: Timeframe }>();
  private readonly failures = new Set<string>();
  private readonly states: Record<Channel, ConnectionStatus> = {
    quotes: "disconnected", candles: "disconnected",
  };

  constructor(private readonly forward: MarketDataListener) {}

  watch(symbol: string, timeframe?: Timeframe) {
    if (timeframe) this.candles.set(subscriptionKey(symbol, timeframe), { symbol, timeframe });
    else this.quotes.add(symbol);
  }

  remove(symbol: string, timeframe?: Timeframe) {
    if (timeframe) {
      const key = subscriptionKey(symbol, timeframe);
      this.candles.delete(key);
      this.failures.delete(key);
      recordFeedHealth([{ symbol, timeframe, state: "removed" }]);
    } else this.quotes.delete(symbol);
    this.publish();
  }

  fail = (symbol: string, timeframe: Timeframe) => {
    const key = subscriptionKey(symbol, timeframe);
    if (!this.candles.has(key)) return;
    this.failures.add(key);
    recordFeedHealth([{ symbol, timeframe, state: "failed" }]);
    this.publish();
  };

  listen = (channel: Channel): MarketDataListener => event => {
    if (event.type === "status") {
      this.states[channel] = event.status;
      if (channel === "candles" && ["error", "reconnecting", "disconnected"].includes(event.status)) {
        const removed = event.status === "disconnected";
        if (removed) this.failures.clear();
        else for (const key of this.candles.keys()) this.failures.add(key);
        recordFeedHealth([...this.candles.values()].map(feed => ({
          ...feed, state: removed ? "removed" : "failed",
        })));
      }
      this.publish();
      return;
    }
    if (event.type === "candle") {
      const { symbol, timeframe } = event;
      const key = subscriptionKey(symbol, timeframe);
      if (!this.candles.has(key)) return;
      const recovered = this.failures.delete(key) || this.states.candles !== "connected";
      this.states.candles = "connected";
      recordFeedHealth([{ symbol, timeframe, state: "ok" }]);
      if (recovered) this.publish();
    }
    this.forward(event);
  };

  private publish() {
    const active: ConnectionStatus[] = [];
    if (this.quotes.size) active.push(this.states.quotes);
    if (this.candles.size) active.push(this.failures.size ? "error" : this.states.candles);
    const order: ConnectionStatus[] = ["error", "reconnecting", "connecting", "connected"];
    const status = order.find(state => active.includes(state)) ?? "disconnected";
    this.forward({ type: "status", provider: "binance", status });
  }
}
