/**
 * MarketDataService (Phase 1, Step 6).
 *
 * Owns the concrete providers (Binance, Bybit, OKX, Bitget, OANDA, TwelveData), routes each
 * symbol to the right one (via the symbol registry), fans normalized
 * `MarketDataEvent`s into `marketDataStore`, and aggregates a single connection
 * status for the UI.
 *
 * It implements `MarketDataServiceBinding`, so once `attachMarketDataService()`
 * binds it, the store's intents (`connect/disconnect/subscribe/unsubscribe`)
 * delegate here. Pure service layer — no React/UI.
 *
 * Reconnect/auto-resubscribe lives in the providers; this service only routes.
 */
import {
  attachMarketDataService,
  getMarketDataState,
  type MarketDataServiceBinding,
} from "@/store/marketDataStore";
import {
  type ConnectionStatus,
  type MarketDataEvent,
  type MarketProvider,
  type MarketSubscription,
  type Timeframe,
  subscriptionKey,
} from "@/types";
import { BinanceProvider } from "./providers/BinanceProvider";
import { PublicExchangeProvider } from "./providers/PublicExchangeProvider";
import { CustomDataProvider } from "./providers/CustomDataProvider";
import { TwelveDataProvider } from "./providers/TwelveDataProvider";
import { OandaProvider } from "./providers/OandaProvider";
import { Mt5Provider } from "./providers/Mt5Provider";
import {
  getMarketSymbol,
  MARKET_SYMBOLS,
  twelveDataSymbolMap,
} from "./symbols";
import { CandleEngine } from "./CandleEngine";
import { AGGREGATED_TIMEFRAME_SOURCE, clearTimeframeAggregationSource, updateAggregatedTimeframe } from "./timeframeAggregation";

/** Providers that stream price ticks only (no klines) → candles are built locally. */
const TICK_ONLY: Record<MarketProvider, boolean> = {
  binance: false,
  bybit: false,
  okx: false,
  bitget: false,
  twelvedata: true,
  oanda: true,
  // MT5 ticks are bid/ask snapshots, not OHLC. Chart candles must come from
  // MT5 rates/history, so do not synthesize candles from ticks.
  mt5: false,
  mock: false,
  custom: false,
};

export interface MarketDataServiceOptions {
  twelveDataApiKey?: string;
  oandaApiKey?: string;
  oandaAccountId?: string;
  oandaPractice?: boolean;
}

export class MarketDataService implements MarketDataServiceBinding {
  private readonly binance: BinanceProvider;
  /** Bulk Binance ticker polling keeps large watchlists off the per-symbol WS control path. */
  private readonly binanceQuotes: PublicExchangeProvider;
  private readonly bybit: PublicExchangeProvider;
  private readonly okx: PublicExchangeProvider;
  private readonly bitget: PublicExchangeProvider;
  private readonly custom: CustomDataProvider;
  private readonly twelve: TwelveDataProvider | null;
  private readonly oanda: OandaProvider | null;
  private readonly mt5: Mt5Provider;

  /** Active canonical symbols per provider (drives connect()/status aggregation). */
  private readonly symbolsByProvider: Record<MarketProvider, Set<string>> = {
    binance: new Set(),
    bybit: new Set(),
    okx: new Set(),
    bitget: new Set(),
    twelvedata: new Set(),
    oanda: new Set(),
    mt5: new Set(),
    mock: new Set(),
    custom: new Set(),
  };

  /** Builds candles from price ticks for tick-only providers. */
  private readonly candleEngine = new CandleEngine();

  /** Active kline timeframe per symbol (so ticks build the right bar). */
  private readonly tfBySymbol = new Map<string, Timeframe>();

  /** Provider-facing subscriptions retained across ticker/kline consumers. */
  private readonly subscriptionsBySymbol = new Map<
    string,
    Map<string, MarketSubscription>
  >();
  /** Defers provider activation until a bulk list switch has registered all symbols. */
  private batchedProviderSubscriptions: Map<MarketDataServiceBinding, MarketSubscription[]> | null = null;

  /** Latest status reported by each provider. */
  private readonly statuses: Record<MarketProvider, ConnectionStatus> = {
    binance: "disconnected",
    bybit: "disconnected",
    okx: "disconnected",
    bitget: "disconnected",
    twelvedata: "disconnected",
    oanda: "disconnected",
    mt5: "disconnected",
    mock: "disconnected",
    custom: "disconnected",
  };

  constructor(opts: MarketDataServiceOptions = {}) {
    const onEvent = (e: MarketDataEvent) => this.handleEvent(e);

    this.binance = new BinanceProvider({ onEvent });
    this.binanceQuotes = new PublicExchangeProvider("binance", onEvent);
    this.bybit = new PublicExchangeProvider("bybit", onEvent);
    this.okx = new PublicExchangeProvider("okx", onEvent);
    this.bitget = new PublicExchangeProvider("bitget", onEvent);
    this.custom = new CustomDataProvider(onEvent);
    this.mt5 = new Mt5Provider({ onEvent });

    // OANDA: the primary forex/metals/indices provider.
    const oandaKey = opts.oandaApiKey ?? process.env.NEXT_PUBLIC_OANDA_API_KEY;
    const oandaAccountId =
      opts.oandaAccountId ?? process.env.NEXT_PUBLIC_OANDA_ACCOUNT_ID;
    if (oandaKey) {
      console.debug("[MarketDataService] OandaProvider ENABLED");
      this.oanda = new OandaProvider({
        onEvent,
        apiKey: oandaKey,
        accountId: opts.oandaAccountId,
        practice: opts.oandaPractice !== false,
        symbolMap: buildOandaSymbolMap(),
      });
    } else {
      this.oanda = null;
      console.debug(
        "[MarketDataService] OandaProvider DISABLED — no NEXT_PUBLIC_OANDA_API_KEY",
      );
    }

    // TwelveData: fallback for forex/metals/indices when OANDA is unavailable.
    const tdKey =
      opts.twelveDataApiKey ?? process.env.NEXT_PUBLIC_TWELVEDATA_API_KEY;
    if (tdKey) {
      console.debug(
        "[MarketDataService] TwelveDataProvider ENABLED (fallback)",
      );
      this.twelve = new TwelveDataProvider({
        onEvent,
        apiKey: tdKey,
        symbolMap: twelveDataSymbolMap(),
      });
    } else {
      this.twelve = null;
      console.debug("[MarketDataService] TwelveData DISABLED — no key");
    }
  }

  // --------------------------------------------------------------- routing
  private route(
    symbol: string,
  ): { provider: MarketProvider; binding: MarketDataServiceBinding } | null {
    const meta = getMarketSymbol(symbol);
    if (!meta) return null;
    if (meta.provider === "custom") return { provider: "custom", binding: this.custom };
    if (meta.provider === "bybit") return { provider: "bybit", binding: this.bybit };
    if (meta.provider === "okx") return { provider: "okx", binding: this.okx };
    if (meta.provider === "bitget") return { provider: "bitget", binding: this.bitget };

    // MT5 symbols are discovered from the backend catalog and routed back to
    // the Go API's MT5 tick cache. No third-party fallback is allowed here.
    if (meta.provider === "mt5") {
      return { provider: "mt5", binding: this.mt5 };
    }

    if (meta.provider === "oanda") {
      if (this.oanda) return { provider: "oanda", binding: this.oanda };
      if (this.twelve) return { provider: "twelvedata", binding: this.twelve };
      console.warn(
        "[MarketDataService] No provider for",
        symbol,
        "— OANDA/TwelveData keys missing",
      );
      return null;
    }

    if (meta.provider === "twelvedata") {
      if (this.twelve) return { provider: "twelvedata", binding: this.twelve };
      console.warn(
        "[MarketDataService] No provider for",
        symbol,
        "— TwelveData key missing",
      );
      return null;
    }

    return { provider: "binance", binding: this.binance };
  }

  private dispatchSubscription(binding: MarketDataServiceBinding, sub: MarketSubscription) {
    if (this.batchedProviderSubscriptions) {
      const batch = this.batchedProviderSubscriptions.get(binding) ?? [];
      batch.push(sub);
      this.batchedProviderSubscriptions.set(binding, batch);
    } else {
      binding.subscribe(sub);
    }
  }

  subscribeMany(subs: readonly MarketSubscription[]) {
    if (this.batchedProviderSubscriptions) {
      for (const sub of subs) this.subscribe(sub);
      return;
    }
    this.batchedProviderSubscriptions = new Map();
    try {
      for (const sub of subs) this.subscribe(sub);
    } finally {
      const batches = this.batchedProviderSubscriptions;
      this.batchedProviderSubscriptions = null;
      for (const [binding, batch] of batches ?? []) {
        if (binding instanceof PublicExchangeProvider) binding.subscribeMany(batch);
        else for (const sub of batch) binding.subscribe(sub);
      }
      this.connect();
    }
  }

  unsubscribeMany(subs: readonly { symbol: string; timeframe?: Timeframe }[]) {
    for (const sub of subs) this.unsubscribe(sub.symbol, sub.timeframe);
  }

  // --------------------------------------------------------------- binding API
  connect() {
    if (this.symbolsByProvider.custom.size > 0) this.custom.connect();
    if (this.symbolsByProvider.binance.size > 0) {
      const allSubscriptions = [...this.subscriptionsBySymbol.values()]
        .flatMap((subscriptions) => [...subscriptions.values()]);
      const hasTicker = allSubscriptions.some((sub) =>
        sub.channels.some((channel) => channel === "ticker" || channel === "miniTicker"),
      );
      const hasKline = allSubscriptions.some((sub) => sub.channels.includes("kline"));
      if (hasKline) this.binance.connect();
      if (hasTicker) this.binanceQuotes.connect();
    }
    if (this.symbolsByProvider.bybit.size > 0) this.bybit.connect();
    if (this.symbolsByProvider.okx.size > 0) this.okx.connect();
    if (this.symbolsByProvider.bitget.size > 0) this.bitget.connect();
    if (this.symbolsByProvider.twelvedata.size > 0) this.twelve?.connect();
    if (this.symbolsByProvider.oanda.size > 0) this.oanda?.connect();
    if (this.symbolsByProvider.mt5.size > 0) this.mt5.connect();
  }

  disconnect() {
    this.custom.disconnect();
    this.binance.disconnect();
    this.binanceQuotes.disconnect();
    this.bybit.disconnect();
    this.okx.disconnect();
    this.bitget.disconnect();
    this.twelve?.disconnect();
    this.oanda?.disconnect();
    this.mt5.disconnect();
  }

  subscribe(sub: MarketSubscription) {
    const routed = this.route(sub.symbol);
    if (!routed) {
      console.warn(
        "[MarketDataService] subscribe DROPPED for",
        sub.symbol,
        "— no route",
      );
      return;
    }
    const aggregateSource = sub.timeframe ? AGGREGATED_TIMEFRAME_SOURCE[sub.timeframe] : undefined;
    if (aggregateSource && TICK_ONLY[routed.provider]) {
      console.warn(
        `[MarketDataService] ${sub.timeframe} aggregation requires a realtime ${aggregateSource.timeframe} candle feed; ${routed.provider} only provides quotes`,
      );
      return;
    }
    const key = subscriptionKey(
      sub.symbol,
      sub.channels.includes("kline") ? sub.timeframe : undefined,
    );
    const subscriptions =
      this.subscriptionsBySymbol.get(sub.symbol) ??
      new Map<string, MarketSubscription>();
    if (subscriptions.has(key)) return;
    subscriptions.set(key, sub);
    this.subscriptionsBySymbol.set(sub.symbol, subscriptions);
    console.debug(
      "[MarketDataService] subscribe",
      sub.symbol,
      "→",
      routed.provider,
    );
    this.symbolsByProvider[routed.provider].add(sub.symbol);
    if (sub.timeframe) this.tfBySymbol.set(sub.symbol, sub.timeframe);
    const routedSub =
      aggregateSource && sub.channels.includes("kline")
        ? { ...sub, timeframe: aggregateSource.timeframe }
        : sub;
    if (routed.provider === "binance") {
      const quoteChannels = routedSub.channels.filter((channel) => channel !== "kline");
      const klineChannels = routedSub.channels.filter((channel) => channel === "kline");
      if (quoteChannels.length > 0) {
        this.dispatchSubscription(this.binanceQuotes, { ...routedSub, channels: quoteChannels });
      }
      if (klineChannels.length > 0) {
        this.dispatchSubscription(this.binance, { ...routedSub, channels: klineChannels });
      }
    } else {
      this.dispatchSubscription(routed.binding, routedSub);
    }
    if (!this.batchedProviderSubscriptions) this.connect();
  }

  unsubscribe(symbol: string, timeframe?: Timeframe) {
    const meta = getMarketSymbol(symbol);
    if (!meta) return;

    const provider = meta.provider;
    const key = subscriptionKey(symbol, timeframe);
    const subscriptions = this.subscriptionsBySymbol.get(symbol);
    const removed = subscriptions?.get(key);
    subscriptions?.delete(key);

    if (!subscriptions || subscriptions.size === 0) {
      this.subscriptionsBySymbol.delete(symbol);
      clearTimeframeAggregationSource(symbol);
      this.symbolsByProvider[provider]?.delete(symbol);
      this.tfBySymbol.delete(symbol);
      this.candleEngine.reset(symbol);
      if (provider === "mt5") getMarketDataState().clearMarketSession(symbol);
    } else if (timeframe) {
      this.candleEngine.reset(symbol, timeframe);
      const remainingKline = [...subscriptions.values()].find((sub) =>
        sub.channels.includes("kline"),
      );
      if (remainingKline?.timeframe) {
        this.tfBySymbol.set(symbol, remainingKline.timeframe);
      } else {
        this.tfBySymbol.delete(symbol);
      }
    }

    const routed = this.route(symbol);
    const aggregateSource = timeframe ? AGGREGATED_TIMEFRAME_SOURCE[timeframe] : undefined;
    if (provider === "binance") {
      const remaining = [...(this.subscriptionsBySymbol.get(symbol)?.values() ?? [])];
      if (
        removed?.channels.some((channel) => channel === "ticker" || channel === "miniTicker") &&
        !remaining.some((sub) => sub.channels.some((channel) => channel === "ticker" || channel === "miniTicker"))
      ) {
        this.binanceQuotes.unsubscribe(symbol);
      }
      if (removed?.channels.includes("kline") && routed) {
        if (aggregateSource) {
          const needsSameSource = remaining.some(
            (sub) => sub.channels.includes("kline") && sub.timeframe === timeframe,
          );
          const sharesSource = remaining.some((sub) => {
            if (!sub.channels.includes("kline") || !sub.timeframe) return false;
            return sub.timeframe === aggregateSource.timeframe ||
              AGGREGATED_TIMEFRAME_SOURCE[sub.timeframe]?.timeframe === aggregateSource.timeframe;
          });
          if (!needsSameSource && !sharesSource) {
            this.binance.unsubscribe(symbol, aggregateSource.timeframe);
          }
        } else if (timeframe) {
          this.binance.unsubscribe(symbol, timeframe);
        }
      }
      return;
    }
    if (routed && aggregateSource) {
      const needsSameSource = [...(this.subscriptionsBySymbol.get(symbol)?.values() ?? [])].some(
        (sub) => sub.channels.includes("kline") && sub.timeframe === timeframe,
      );
      const sharesSource = [...(this.subscriptionsBySymbol.get(symbol)?.values() ?? [])].some(
        (sub) => {
          if (!sub.channels.includes("kline") || !sub.timeframe) return false;
          return sub.timeframe === aggregateSource.timeframe ||
            AGGREGATED_TIMEFRAME_SOURCE[sub.timeframe]?.timeframe === aggregateSource.timeframe;
        },
      );
      if (!needsSameSource && !sharesSource) routed.binding.unsubscribe(symbol, aggregateSource.timeframe);
    } else if (routed) {
      routed.binding.unsubscribe(symbol, timeframe);
    }
  }

  // --------------------------------------------------------------- event routing
  private handleEvent(event: MarketDataEvent) {
    const store = getMarketDataState();
    switch (event.type) {
      case "quote": {
        store.updateQuote(event.quote);
        if (TICK_ONLY[event.provider]) {
          const tf = this.tfBySymbol.get(event.symbol);
          if (tf) {
            if (!this.candleEngine.getCurrent(event.symbol, tf)) {
              this.candleEngine.seedHistory(
                event.symbol,
                tf,
                store.getCandles(event.symbol, tf),
              );
            }
            const { current, closed } = this.candleEngine.applyTick(
              event.symbol,
              tf,
              event.quote.last,
              Math.floor(event.quote.timestamp / 1000),
              event.quote.volume,
            );
            if (closed) store.updateCandle(event.symbol, tf, closed);
            store.updateCandle(event.symbol, tf, current);
          }
        }
        break;
      }
      case "quotes":
        store.updateQuotes(event.quotes);
        break;
      case "candle":
        store.updateCandle(event.symbol, event.timeframe, event.candle);
        for (const sub of this.subscriptionsBySymbol.get(event.symbol)?.values() ?? []) {
          if (!sub.channels.includes("kline") || !sub.timeframe) continue;
          const source = AGGREGATED_TIMEFRAME_SOURCE[sub.timeframe];
          if (!source || source.timeframe !== event.timeframe) continue;
          const latest = updateAggregatedTimeframe(event.symbol, sub.timeframe, event.candle);
          if (latest) store.updateCandle(event.symbol, sub.timeframe, latest);
        }
        break;
      case "status":
        this.statuses[event.provider] = event.status;
        if (event.provider === "mt5" && event.status !== "connected") {
          store.clearMarketSessions("mt5");
        }
        store.setConnectionStatus(this.aggregateStatus());
        break;
      case "sessions":
        store.setMarketSessions(event.sessions);
        break;
    }
  }

  /** Collapse per-provider statuses (only providers with active subs count). */
  private aggregateStatus(): ConnectionStatus {
    const active = (
      Object.keys(this.symbolsByProvider) as MarketProvider[]
    ).filter((p) => this.symbolsByProvider[p].size > 0);
    if (active.length === 0) return "disconnected";
    const s = active.map((p) => this.statuses[p]);
    if (s.includes("connected")) return "connected";
    if (s.includes("connecting")) return "connecting";
    if (s.includes("reconnecting")) return "reconnecting";
    if (s.includes("error")) return "error";
    return "disconnected";
  }
}

// ---- singleton bootstrap ----------------------------------------------------
let singleton: MarketDataService | null = null;

/**
 * Lazily create the service and bind it to the store. Call once during app
 * bootstrap (GlobalRuntime → useMarketDataBootstrap). Idempotent.
 */
export function getMarketDataService(
  opts?: MarketDataServiceOptions,
): MarketDataService {
  if (!singleton) {
    singleton = new MarketDataService(opts);
    attachMarketDataService(singleton);
  }
  return singleton;
}

// ---- symbol maps -------------------------------------------------------------

/** Canonical app id → OANDA instrument name (EUR_USD format). */
function buildOandaSymbolMap(): Record<string, string> {
  return Object.fromEntries(
    MARKET_SYMBOLS.filter((s) => s.provider === "oanda").map((s) => [
      s.id,
      s.providerSymbol,
    ]),
  );
}
