import type { MarketCandle, MarketQuote, MarketSymbol, Timeframe } from "@/types";
import { TF_SECONDS } from "@/types";
import { marketSymbolFromPublicSpot, type PublicSpotProvider } from "./symbols";

export type PublicExchangeId = PublicSpotProvider;

export interface PublicExchangeApiEntry {
  category: "instruments" | "ticker" | "candles" | "orderbook" | "trades" | "derivatives";
  path: string;
  auth: "none";
  integrated: boolean;
}

/** Public market-data endpoints only; account, order, and private endpoints are excluded. */
export const PUBLIC_EXCHANGE_API_CATALOG: Readonly<Record<PublicExchangeId, readonly PublicExchangeApiEntry[]>> = {
  binance: [
    { category: "instruments", path: "GET /api/v3/exchangeInfo", auth: "none", integrated: true },
    { category: "ticker", path: "GET /api/v3/ticker/24hr", auth: "none", integrated: true },
    { category: "candles", path: "GET /api/v3/klines", auth: "none", integrated: true },
    { category: "orderbook", path: "GET /api/v3/depth", auth: "none", integrated: false },
    { category: "trades", path: "GET /api/v3/aggTrades", auth: "none", integrated: false },
  ],
  bybit: [
    { category: "instruments", path: "GET /v5/market/instruments-info", auth: "none", integrated: true },
    { category: "ticker", path: "GET /v5/market/tickers", auth: "none", integrated: true },
    { category: "candles", path: "GET /v5/market/kline", auth: "none", integrated: true },
    { category: "orderbook", path: "GET /v5/market/orderbook", auth: "none", integrated: false },
    { category: "trades", path: "GET /v5/market/recent-trade", auth: "none", integrated: false },
    { category: "derivatives", path: "GET /v5/market/funding/history · GET /v5/market/open-interest", auth: "none", integrated: false },
  ],
  okx: [
    { category: "instruments", path: "GET /api/v5/public/instruments", auth: "none", integrated: true },
    { category: "ticker", path: "GET /api/v5/market/ticker · GET /api/v5/market/tickers", auth: "none", integrated: true },
    { category: "candles", path: "GET /api/v5/market/candles · GET /api/v5/market/history-candles", auth: "none", integrated: true },
    { category: "orderbook", path: "GET /api/v5/market/books", auth: "none", integrated: false },
    { category: "trades", path: "GET /api/v5/market/trades", auth: "none", integrated: false },
    { category: "derivatives", path: "GET /api/v5/public/funding-rate · GET /api/v5/public/open-interest", auth: "none", integrated: false },
  ],
  bitget: [
    { category: "instruments", path: "GET /api/v3/market/instruments", auth: "none", integrated: true },
    { category: "ticker", path: "GET /api/v3/market/tickers", auth: "none", integrated: true },
    { category: "candles", path: "GET /api/v3/market/candles · GET /api/v3/market/history-candles", auth: "none", integrated: true },
    { category: "orderbook", path: "GET /api/v3/market/orderbook", auth: "none", integrated: false },
    { category: "trades", path: "GET /api/v3/market/fills", auth: "none", integrated: false },
  ],
};

const API_BASE: Record<Exclude<PublicExchangeId, "binance">, string> = {
  bybit: "https://api.bybit.com",
  okx: "https://www.okx.com",
  bitget: "https://api.bitget.com",
};
const BINANCE_INFO = "https://data-api.binance.vision/api/v3/exchangeInfo";
const DEFAULT_TIMEOUT_MS = 12_000;

const EXCHANGE_PROVIDER_BY_HOST: Readonly<Record<string, PublicExchangeId>> = {
  "data-api.binance.vision": "binance",
  "api.bybit.com": "bybit",
  "www.okx.com": "okx",
  "api.bitget.com": "bitget",
};

function browserExchangeProxyUrl(rawUrl: string): string {
  if (typeof window === "undefined") return rawUrl;
  const upstream = new URL(rawUrl);
  const provider = EXCHANGE_PROVIDER_BY_HOST[upstream.hostname.toLowerCase()];
  if (!provider) return rawUrl;
  const params = new URLSearchParams({ provider, path: upstream.pathname });
  upstream.searchParams.forEach((value, key) => params.set(key, value));
  return "/api/market-data/public-exchange?" + params.toString();
}
const CATALOG_ORDER: Record<string, number> = { USDT: 0, USDC: 1, BTC: 2, ETH: 3, EUR: 4 };

type JsonRecord = Record<string, unknown>;
type RawCandle = unknown[];

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function stringValue(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function numberValue(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(new DOMException("Public market-data request timed out", "TimeoutError")),
    DEFAULT_TIMEOUT_MS,
  );
  const forwardAbort = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", forwardAbort, { once: true });
  if (signal?.aborted) forwardAbort();
  try {
    const response = await fetch(browserExchangeProxyUrl(url), { signal: controller.signal, cache: "no-store" });
    if (!response.ok) throw new Error(`Public market-data request ${response.status}: ${url}`);
    return await response.json() as unknown;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", forwardAbort);
  }
}

function buildExchangeSymbols(provider: PublicExchangeId, payload: unknown): MarketSymbol[] {
  const root = asRecord(payload);
  let entries: unknown[] = [];
  if (provider === "binance") entries = asArray(root?.symbols);
  if (provider === "bybit") entries = asArray(asRecord(root?.result)?.list);
  if (provider === "okx") entries = asArray(root?.data);
  if (provider === "bitget") entries = asArray(root?.data);

  const symbols: MarketSymbol[] = [];
  for (const value of entries) {
    const row = asRecord(value);
    if (!row) continue;
    let providerSymbol = "";
    let base = "";
    let quote = "";
    let tickSize: string | number = "0.01";
    let online = true;

    if (provider === "binance") {
      providerSymbol = stringValue(row.symbol);
      base = stringValue(row.baseAsset);
      quote = stringValue(row.quoteAsset);
      const priceFilter = asArray(row.filters)
        .map(asRecord)
        .find((filter) => filter?.filterType === "PRICE_FILTER");
      tickSize = stringValue(priceFilter?.tickSize) || "0.01";
      online = row.status === "TRADING" && row.isSpotTradingAllowed !== false;
    } else if (provider === "bybit") {
      providerSymbol = stringValue(row.symbol);
      base = stringValue(row.baseCoin);
      quote = stringValue(row.quoteCoin);
      tickSize = stringValue(asRecord(row.priceFilter)?.tickSize) || "0.01";
      online = row.status === "Trading";
    } else if (provider === "okx") {
      providerSymbol = stringValue(row.instId);
      base = stringValue(row.baseCcy);
      quote = stringValue(row.quoteCcy);
      tickSize = stringValue(row.tickSz) || "0.01";
      online = row.instType === "SPOT" && row.state === "live";
    } else {
      providerSymbol = stringValue(row.symbol);
      base = stringValue(row.baseCoin);
      quote = stringValue(row.quoteCoin);
      const precision = Number(row.pricePrecision);
      tickSize = Number.isInteger(precision) && precision >= 0
        ? precision === 0 ? "1" : `0.${"0".repeat(precision - 1)}1`
        : "0.01";
      online = stringValue(row.category).toUpperCase() === "SPOT" && stringValue(row.status).toLowerCase() === "online";
    }

    if (!online || !providerSymbol || !base || !quote) continue;
    symbols.push(marketSymbolFromPublicSpot(provider, providerSymbol, base, quote, tickSize));
  }

  return symbols.sort((left, right) =>
    (CATALOG_ORDER[left.quote ?? ""] ?? 99) - (CATALOG_ORDER[right.quote ?? ""] ?? 99) ||
    left.providerSymbol.localeCompare(right.providerSymbol),
  );
}

function assertExchangeSuccess(provider: PublicExchangeId, payload: unknown): void {
  const root = asRecord(payload);
  if (provider === "bybit" && numberValue(root?.retCode) !== 0) {
    throw new Error(`Bybit public API: ${stringValue(root?.retMsg) || "request failed"}`);
  }
  if (provider === "okx" && stringValue(root?.code) !== "0") {
    throw new Error(`OKX public API: ${stringValue(root?.msg) || "request failed"}`);
  }
  if (provider === "bitget" && stringValue(root?.code) !== "00000") {
    throw new Error(`Bitget public API: ${stringValue(root?.msg) || "request failed"}`);
  }
}

async function loadExchangeSymbols(provider: PublicExchangeId): Promise<MarketSymbol[]> {
  let url: string;
  if (provider === "binance") {
    url = BINANCE_INFO;
  } else if (provider === "bybit") {
    url = `${API_BASE.bybit}/v5/market/instruments-info?category=spot`;
  } else if (provider === "okx") {
    url = `${API_BASE.okx}/api/v5/public/instruments?instType=SPOT`;
  } else {
    url = `${API_BASE.bitget}/api/v3/market/instruments?category=SPOT`;
  }
  const payload = await fetchJson(url);
  assertExchangeSuccess(provider, payload);
  return buildExchangeSymbols(provider, payload);
}

let catalogFlight: Promise<MarketSymbol[]> | null = null;

/** Load all public spot instrument catalogs, keeping successful exchanges when one host is unavailable. */
export function fetchPublicSpotCatalog(): Promise<MarketSymbol[]> {
  if (catalogFlight) return catalogFlight;
  catalogFlight = Promise.allSettled(
    (["binance", "bybit", "okx", "bitget"] as const).map(loadExchangeSymbols),
  ).then((results) => {
    const symbols = results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
    if (symbols.length === 0) catalogFlight = null;
    return symbols;
  });
  return catalogFlight;
}

interface RawQuote {
  providerSymbol: string;
  quote: Omit<MarketQuote, "symbol">;
}

function quoteFromRow(provider: PublicExchangeId, row: JsonRecord): RawQuote | null {
  const providerSymbol = stringValue(
    provider === "okx" ? row.instId : row.symbol,
  ).toUpperCase();
  if (!providerSymbol) return null;

  const last = numberValue(provider === "okx" ? row.last : row.lastPrice);
  const open = numberValue(
    provider === "binance"
      ? row.openPrice
      : provider === "bybit"
        ? row.prevPrice24h
        : provider === "okx"
          ? row.open24h
          : row.openPrice24h,
  );
  if (!(last > 0)) return null;
  const high = numberValue(provider === "bybit" ? row.highPrice24h : provider === "okx" ? row.high24h : row.highPrice24h);
  const low = numberValue(provider === "bybit" ? row.lowPrice24h : provider === "okx" ? row.low24h : row.lowPrice24h);
  const volume = numberValue(provider === "okx" ? row.vol24h : row.volume24h);
  const quoteVolume24h = numberValue(
    provider === "binance"
      ? row.quoteVolume
      : provider === "okx"
        ? row.volCcy24h
        : row.turnover24h,
  ) || volume * last;
  const bid = numberValue(provider === "okx" ? row.bidPx : row.bid1Price || row.bidPrice);
  const ask = numberValue(provider === "okx" ? row.askPx : row.ask1Price || row.askPrice);
  const timestamp = numberValue(provider === "binance" ? row.closeTime : provider === "okx" || provider === "bitget" ? row.ts : 0) || Date.now();
  const change = provider === "binance" ? numberValue(row.priceChange) : open > 0 ? last - open : 0;
  const changePct = provider === "binance"
    ? numberValue(row.priceChangePercent)
    : open > 0
      ? change / open * 100
      : numberValue(row.price24hPcnt) * (provider === "bybit" || provider === "bitget" ? 100 : 1);
  return {
    providerSymbol,
    quote: {
      last,
      change,
      changePct,
      open: open || undefined,
      high: high || undefined,
      low: low || undefined,
      volume,
      quoteVolume24h,
      bid: bid || undefined,
      ask: ask || undefined,
      timestamp,
    },
  };
}

/** One unauthenticated bulk ticker request per exchange, normalized for registered symbols. */
export async function fetchPublicExchangeQuotes(
  provider: PublicExchangeId,
  symbols: readonly MarketSymbol[],
  signal?: AbortSignal,
): Promise<Map<string, MarketQuote>> {
  const url = provider === "binance"
    ? "https://data-api.binance.vision/api/v3/ticker/24hr"
    : provider === "bybit"
      ? API_BASE.bybit + "/v5/market/tickers?category=spot"
      : provider === "okx"
        ? API_BASE.okx + "/api/v5/market/tickers?instType=SPOT"
        : API_BASE.bitget + "/api/v3/market/tickers?category=SPOT";
  const rawPayload = await fetchJson(url, signal);
  assertExchangeSuccess(provider, rawPayload);
  const payload = asRecord(rawPayload);
  const rows = provider === "binance"
    ? asArray(rawPayload)
    : provider === "bybit"
      ? asArray(asRecord(payload?.result)?.list)
      : asArray(payload?.data);
  const wanted = new Map(symbols.map((symbol) => [symbol.providerSymbol.toUpperCase(), symbol.id]));
  const quotes = new Map<string, MarketQuote>();
  for (const value of rows) {
    const row = asRecord(value);
    if (!row) continue;
    const normalized = quoteFromRow(provider, row);
    if (!normalized) continue;
    const id = wanted.get(normalized.providerSymbol);
    if (!id) continue;
    quotes.set(id, { ...normalized.quote, symbol: id });
  }
  return quotes;
}

/** Sum the latest 30 complete UTC daily candles in quote-currency turnover. */
export async function fetchPublicSpot30dTurnover(
  provider: PublicExchangeId,
  symbol: string,
  signal?: AbortSignal,
): Promise<number> {
  const params = new URLSearchParams();
  let url: string;
  if (provider === "binance") {
    params.set("symbol", symbol);
    params.set("interval", "1d");
    params.set("limit", "31");
    url = "https://data-api.binance.vision/api/v3/klines?" + params.toString();
  } else if (provider === "bybit") {
    params.set("category", "spot");
    params.set("symbol", symbol);
    params.set("interval", "D");
    params.set("limit", "31");
    url = API_BASE.bybit + "/v5/market/kline?" + params.toString();
  } else if (provider === "okx") {
    params.set("instId", symbol);
    params.set("bar", "1D");
    params.set("limit", "31");
    url = API_BASE.okx + "/api/v5/market/candles?" + params.toString();
  } else {
    params.set("category", "SPOT");
    params.set("symbol", symbol);
    params.set("interval", "1D");
    params.set("limit", "31");
    url = API_BASE.bitget + "/api/v3/market/candles?" + params.toString();
  }

  const payload = await fetchJson(url, signal);
  assertExchangeSuccess(provider, payload);
  const root = asRecord(payload);
  const rows = provider === "binance"
    ? asArray(payload)
    : provider === "bybit"
      ? asArray(asRecord(root?.result)?.list)
      : asArray(root?.data);
  const utcToday = Math.floor(Date.now() / 86_400_000) * 86_400_000;
  const earliest = utcToday - 30 * 86_400_000;
  const complete = rows
    .filter((value): value is unknown[] =>
      Array.isArray(value) && value.length >= (provider === "binance" || provider === "okx" ? 8 : 7),
    )
    .map((row) => {
      const time = numberValue(row[0]);
      const rawTurnover = numberValue(
        provider === "binance" || provider === "okx" ? row[7] : provider === "bybit" ? row[6] : row[6],
      );
      const close = numberValue(row[4]);
      const baseVolume = numberValue(row[5]);
      return {
        time,
        turnover: rawTurnover > 0 ? rawTurnover : close * baseVolume,
      };
    })
    .filter((day) => day.time >= earliest && day.time < utcToday && day.turnover >= 0)
    .sort((left, right) => left.time - right.time)
    .slice(-30);
  return complete.reduce((sum, day) => sum + day.turnover, 0);
}

const NATIVE_INTERVALS: Readonly<Record<Exclude<PublicExchangeId, "binance">, Readonly<Record<string, string>>>> = {
  bybit: { "1m": "1", "3m": "3", "5m": "5", "15m": "15", "30m": "30", "1H": "60", "2H": "120", "4H": "240", "1D": "D", "1W": "W", "1M": "M" },
  okx: { "1m": "1m", "3m": "3m", "5m": "5m", "15m": "15m", "30m": "30m", "1H": "1H", "2H": "2H", "4H": "4H", "1D": "1D", "1W": "1W", "1M": "1M" },
  bitget: { "1m": "1m", "3m": "3m", "5m": "5m", "15m": "15m", "30m": "30m", "1H": "1H", "4H": "4H", "1D": "1D", "1W": "1W", "1M": "1M" },
};

function candleRows(provider: Exclude<PublicExchangeId, "binance">, payload: unknown): unknown[] {
  const root = asRecord(payload);
  return provider === "bybit"
    ? asArray(asRecord(root?.result)?.list)
    : asArray(root?.data);
}

function candleFromRow(
  provider: Exclude<PublicExchangeId, "binance">,
  value: unknown,
  timeframe: Timeframe,
): MarketCandle | null {
  if (!Array.isArray(value) || value.length < 6) return null;
  const row = value as RawCandle;
  const time = Math.floor(numberValue(row[0]) / 1000);
  const open = numberValue(row[1]);
  const high = numberValue(row[2]);
  const low = numberValue(row[3]);
  const close = numberValue(row[4]);
  const volume = numberValue(row[5]);
  if (!time || !(open > 0) || !(high > 0) || !(low > 0) || !(close > 0)) return null;
  const confirmed = provider === "okx" && row[8] != null ? stringValue(row[8]) === "1" : undefined;
  return {
    time,
    open,
    high,
    low,
    close,
    volume,
    closed: confirmed ?? time + TF_SECONDS[timeframe] <= Math.floor(Date.now() / 1000),
  };
}

function candlesUrl(
  provider: Exclude<PublicExchangeId, "binance">,
  symbol: string,
  timeframe: Timeframe,
  limit: number,
  beforeMs?: number,
  historical = false,
): string {
  const interval = NATIVE_INTERVALS[provider][timeframe];
  if (!interval) throw new Error(`${provider} does not provide native ${timeframe} candles`);
  if (provider === "bybit") {
    const params = new URLSearchParams({ category: "spot", symbol, interval, limit: String(limit) });
    if (beforeMs) params.set("end", String(beforeMs));
    return `${API_BASE.bybit}/v5/market/kline?${params}`;
  }
  if (provider === "okx") {
    const params = new URLSearchParams({ instId: symbol, bar: interval, limit: String(limit) });
    if (beforeMs) params.set("after", String(beforeMs));
    const path = historical ? "history-candles" : "candles";
    return `${API_BASE.okx}/api/v5/market/${path}?${params}`;
  }
  const params = new URLSearchParams({ category: "SPOT", symbol, interval, limit: String(limit) });
  if (beforeMs) params.set("endTime", String(beforeMs));
  const path = historical ? "history-candles" : "candles";
  return `${API_BASE.bitget}/api/v3/market/${path}?${params}`;
}

/** Load ascending, normalized public exchange candles with left-side pagination. */
export async function fetchPublicExchangeCandles(
  provider: Exclude<PublicExchangeId, "binance">,
  symbol: string,
  timeframe: Timeframe,
  limit: number,
  before?: number,
  signal?: AbortSignal,
): Promise<MarketCandle[]> {
  const maxPage = provider === "okx" ? 300 : 1000;
  let remaining = Math.max(1, limit);
  let cursorMs = before ? before * 1000 : undefined;
  let previousOldest = Number.POSITIVE_INFINITY;
  const accumulated: MarketCandle[] = [];

  while (remaining > 0) {
    const pageSize = Math.min(remaining, maxPage);
    const historyAgeMs = provider === "okx" ? 2 * 24 * 60 * 60 * 1000 : 90 * 24 * 60 * 60 * 1000;
    const historyCutoffMs = Date.now() - historyAgeMs;
    const useHistory = (provider === "okx" || provider === "bitget") &&
      cursorMs != null && cursorMs < historyCutoffMs;
    const payload = await fetchJson(
      candlesUrl(provider, symbol, timeframe, pageSize, cursorMs, useHistory),
      signal,
    );
    assertExchangeSuccess(provider, payload);
    const rows = candleRows(provider, payload);
    if (rows.length === 0) {
      if ((provider === "okx" || provider === "bitget") && !useHistory && accumulated.length < limit) {
        cursorMs = historyCutoffMs;
        continue;
      }
      break;
    }
    const parsed = rows
      .map((row) => candleFromRow(provider, row, timeframe))
      .filter((candle): candle is MarketCandle => candle !== null);
    if (parsed.length === 0) break;
    const oldest = Math.min(...parsed.map((candle) => candle.time));
    if (oldest >= previousOldest) break;
    previousOldest = oldest;
    accumulated.unshift(...parsed.filter((candle) => before == null || candle.time < before));
    remaining = limit - accumulated.length;
    if (rows.length < pageSize || parsed.length < pageSize) {
      if ((provider === "okx" || provider === "bitget") && !useHistory && accumulated.length < limit) {
        cursorMs = historyCutoffMs;
        continue;
      }
      break;
    }
    cursorMs = provider === "okx" ? oldest * 1000 : oldest * 1000 - 1;
  }

  const byTime = new Map<number, MarketCandle>();
  for (const candle of accumulated) byTime.set(candle.time, candle);
  return [...byTime.values()].sort((left, right) => left.time - right.time).slice(-limit);
}
