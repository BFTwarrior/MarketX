import type { FeedObservation } from "@/store/marketFeedHealth";
import type { MarketDataEvent, MarketDataListener, MarketProvider, MarketSubscription, Timeframe } from "@/types";
import type { MarketDataServiceBinding } from "@/store/marketDataStore";
import { subscriptionKey } from "@/types";
import { fetchPublicExchangeCandles, fetchPublicExchangeQuotes } from "../publicExchangeData";
import { getMarketSymbol } from "../symbols";

const POLL_INTERVAL_MS = 5_000;
type PublicPollingExchange = Extract<MarketProvider, "binance" | "bybit" | "okx" | "bitget" | "gate">;

/** Public, keyless exchange market data polled through read-only REST endpoints. */
export class PublicExchangeProvider implements MarketDataServiceBinding {
  readonly name: PublicPollingExchange;
  private listener: MarketDataListener;
  private readonly subscriptions = new Map<string, Map<string, MarketSubscription>>();
  private active = false;
  private polling = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private controller: AbortController | null = null;

  constructor(
    name: PublicPollingExchange,
    listener: MarketDataListener,
    private readonly observe?: (batch: FeedObservation[]) => void,
  ) {
    this.name = name;
    this.listener = listener;
  }

  setListener(listener: MarketDataListener) {
    this.listener = listener;
  }

  connect() {
    if (this.active) return;
    this.active = true;
    this.emitStatus("connecting");
    void this.poll();
  }

  disconnect() {
    this.active = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.controller?.abort();
    this.controller = null;
    for (const [symbol, subscriptions] of this.subscriptions) {
      this.observe?.([...subscriptions.values()].map(sub => ({
        symbol, timeframe: sub.timeframe, state: "removed",
      })));
    }
    this.emitStatus("disconnected");
  }

  subscribe(sub: MarketSubscription) {
    this.subscribeMany([sub]);
  }

  subscribeMany(subscriptions: readonly MarketSubscription[]) {
    let changed = false;
    for (const sub of subscriptions) {
      const symbolSubscriptions = this.subscriptions.get(sub.symbol) ?? new Map<string, MarketSubscription>();
      const key = subscriptionKey(sub.symbol, sub.channels.includes("kline") ? sub.timeframe : undefined);
      if (symbolSubscriptions.get(key) === sub) continue;
      symbolSubscriptions.set(key, sub);
      this.subscriptions.set(sub.symbol, symbolSubscriptions);
      changed = true;
    }
    if (changed && this.active) void this.poll();
  }

  unsubscribe(symbol: string, timeframe?: Timeframe) {
    const symbolSubscriptions = this.subscriptions.get(symbol);
    if (!symbolSubscriptions) return;
    const key = subscriptionKey(symbol, timeframe);
    symbolSubscriptions.delete(key);
    this.observe?.([{ symbol, timeframe, state: "removed" }]);
    if (symbolSubscriptions.size === 0) {
      this.subscriptions.delete(symbol);
      this.observe?.([{ symbol, state: "removed" }]);
    }
  }

  private async poll() {
    if (!this.active || this.polling) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.polling = true;
    this.controller = new AbortController();
    const signal = this.controller.signal;
    try {
      const symbols = [...this.subscriptions.keys()]
        .map(id => getMarketSymbol(id))
        .filter((symbol): symbol is NonNullable<typeof symbol> => symbol?.provider === this.name);
      if (symbols.length === 0) {
        this.emitStatus("disconnected");
        return;
      }

      const tasks = [this.pollQuotes(symbols, signal)];
      if (this.name !== "binance") {
        for (const [symbol, group] of this.subscriptions) {
          for (const sub of group.values()) {
            if (sub.channels.includes("kline") && sub.timeframe) {
              tasks.push(this.pollCandle(this.name, symbol, sub.timeframe, signal));
            }
          }
        }
      }
      const results = await Promise.allSettled(tasks);
      if (!this.active || signal.aborted) return;
      const failed = results.find(result => result.status === "rejected");
      if (failed) this.emitStatus("error", errorMessage(failed.reason));
      else this.emitStatus("connected");
    } finally {
      this.polling = false;
      this.controller = null;
      if (this.active && this.subscriptions.size > 0) {
        this.timer = setTimeout(() => {
          this.timer = null;
          void this.poll();
        }, signal.aborted ? 0 : POLL_INTERVAL_MS);
      }
    }
  }

  private async pollQuotes(
    symbols: NonNullable<ReturnType<typeof getMarketSymbol>>[],
    signal: AbortSignal,
  ) {
    const received = new Set<string>();
    try {
      const quotes = await fetchPublicExchangeQuotes(this.name, symbols, signal);
      if (signal.aborted) return;
      const batch = [...quotes.values()].filter(quote => this.subscriptions.has(quote.symbol));
      if (!batch.length && symbols.some(s => this.subscriptions.has(s.id))) {
        throw new Error("No matching public quotes returned");
      }
      for (const quote of batch) received.add(quote.symbol);
      if (batch.length) this.emit({ type: "quotes", provider: this.name, quotes: batch });
    } finally {
      if (!signal.aborted) this.observe?.(symbols.filter(s => this.subscriptions.has(s.id)).map(s => ({
        symbol: s.id, state: received.has(s.id) ? "ok" : "failed",
      })));
    }
  }

  private async pollCandle(
    exchange: Exclude<PublicPollingExchange, "binance">,
    symbol: string,
    timeframe: Timeframe,
    signal: AbortSignal,
  ) {
    const meta = getMarketSymbol(symbol);
    if (meta?.provider !== exchange) return;
    const key = subscriptionKey(symbol, timeframe);
    const subscribed = () => !signal.aborted && this.subscriptions.get(symbol)?.has(key);
    try {
      const candles = await fetchPublicExchangeCandles(exchange, meta.providerSymbol, timeframe, 1, undefined, signal);
      if (!subscribed()) return;
      const candle = candles.at(-1);
      if (!candle) throw new Error("No public candle returned");
      this.emit({ type: "candle", provider: exchange, symbol, timeframe, candle });
      this.observe?.([{ symbol, timeframe, state: "ok" }]);
    } catch (error) {
      if (!subscribed()) return;
      this.observe?.([{ symbol, timeframe, state: "failed" }]);
      throw error;
    }
  }

  private emit(event: MarketDataEvent) {
    this.listener(event);
  }

  private emitStatus(status: "disconnected" | "connecting" | "connected" | "error", error?: string) {
    this.listener({ type: "status", provider: this.name, status, error });
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
