import type { MarketDataEvent, MarketDataListener, MarketProvider, MarketSubscription, Timeframe } from "@/types";
import type { MarketDataServiceBinding } from "@/store/marketDataStore";
import { subscriptionKey } from "@/types";
import { fetchPublicExchangeCandles, fetchPublicExchangeQuotes } from "../publicExchangeData";
import { getMarketSymbol } from "../symbols";

const POLL_INTERVAL_MS = 5_000;
type PublicPollingExchange = Extract<MarketProvider, "binance" | "bybit" | "okx" | "bitget">;

/** Public, keyless exchange market data polled through read-only REST endpoints. */
export class PublicExchangeProvider implements MarketDataServiceBinding {
  readonly name: PublicPollingExchange;
  private listener: MarketDataListener;
  private readonly subscriptions = new Map<string, Map<string, MarketSubscription>>();
  private active = false;
  private polling = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private controller: AbortController | null = null;

  constructor(name: PublicPollingExchange, listener: MarketDataListener) {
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
    if (timeframe) symbolSubscriptions.delete(subscriptionKey(symbol, timeframe));
    else symbolSubscriptions.clear();
    if (symbolSubscriptions.size === 0) this.subscriptions.delete(symbol);
  }

  private async poll() {
    if (!this.active || this.polling) return;
    this.polling = true;
    this.controller = new AbortController();
    const signal = this.controller.signal;
    let received = 0;
    let lastError: unknown;
    try {
      const symbols = [...this.subscriptions.keys()]
        .map((id) => getMarketSymbol(id))
        .filter((symbol): symbol is NonNullable<typeof symbol> => symbol?.provider === this.name);
      if (symbols.length === 0) {
        this.emitStatus("disconnected");
        return;
      }

      const quoteResult = await this.pollQuotes(symbols, signal);
      received += quoteResult.received;
      if (quoteResult.hasError) lastError = quoteResult.lastError;

      if (this.name !== "binance") {
        const candleResult = await this.pollCandles(this.name, signal);
        received += candleResult.received;
        if (candleResult.hasError) lastError = candleResult.lastError;
      }

      if (!this.active || signal.aborted) return;
      if (received > 0) {
        this.emitStatus("connected");
      } else if (lastError) {
        this.emitStatus("error", errorMessage(lastError));
      } else {
        this.emitStatus("error", "No matching public market data returned");
      }
    } catch (error) {
      if (this.active && !signal.aborted) {
        lastError = error;
        this.emitStatus("error", errorMessage(error));
      }
    } finally {
      this.polling = false;
      this.controller = null;
      if (this.active && this.subscriptions.size > 0) {
        this.timer = setTimeout(() => {
          this.timer = null;
          void this.poll();
        }, POLL_INTERVAL_MS);
      }
    }
  }

  private async pollQuotes(
    symbols: NonNullable<ReturnType<typeof getMarketSymbol>>[],
    signal: AbortSignal,
  ): Promise<{ received: number; hasError: boolean; lastError?: unknown }> {
    let received = 0;
    let lastError: unknown;
    let hasError = false;
    try {
      const quotes = await fetchPublicExchangeQuotes(this.name, symbols, signal);
      const batch = [...quotes.values()];
      if (batch.length > 0) {
        this.emit({ type: "quotes", provider: this.name, quotes: batch });
        received += batch.length;
      }
    } catch (error) {
      lastError = error;
      hasError = true;
    }
    return { received, hasError, lastError };
  }

  private async pollCandles(
    exchange: Exclude<PublicPollingExchange, "binance">,
    signal: AbortSignal,
  ): Promise<{ received: number; hasError: boolean; lastError?: unknown }> {
    const candleSubscriptions = [...this.subscriptions.entries()].flatMap(([symbol, byKey]) =>
      [...byKey.values()]
        .filter((sub) => sub.channels.includes("kline") && sub.timeframe)
        .map((sub) => ({ symbol, timeframe: sub.timeframe! })),
    );
    const candleResults = await Promise.allSettled(
      candleSubscriptions.map(async ({ symbol, timeframe }) => {
        const meta = getMarketSymbol(symbol);
        if (!meta || meta.provider !== exchange) return null;
        const candles = await fetchPublicExchangeCandles(
          exchange,
          meta.providerSymbol,
          timeframe,
          1,
          undefined,
          signal,
        );
        const candle = candles.at(-1);
        if (!candle) return null;
        this.emit({ type: "candle", provider: exchange, symbol, timeframe, candle });
        return candle;
      }),
    );
    let received = 0;
    let lastError: unknown;
    let hasError = false;
    for (const result of candleResults) {
      if (result.status === "fulfilled" && result.value) received += 1;
      else if (result.status === "rejected") {
        lastError = result.reason;
        hasError = true;
      }
    }
    return { received, hasError, lastError };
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
