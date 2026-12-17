import type { PublicSpotProvider } from "./symbols";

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
  gate: [
    { category: "instruments", path: "GET /api/v4/spot/currency_pairs", auth: "none", integrated: true },
    { category: "ticker", path: "GET /api/v4/spot/tickers", auth: "none", integrated: true },
    { category: "candles", path: "GET /api/v4/spot/candlesticks", auth: "none", integrated: true },
    { category: "orderbook", path: "GET /api/v4/spot/order_book", auth: "none", integrated: false },
    { category: "trades", path: "GET /api/v4/spot/trades", auth: "none", integrated: false },
  ],
};

export const API_BASE: Record<Exclude<PublicExchangeId, "binance">, string> = {
  bybit: "https://api.bybit.com",
  okx: "https://www.okx.com",
  bitget: "https://api.bitget.com",
  gate: "https://api.gateio.ws",
};
export const BINANCE_INFO = "https://data-api.binance.vision/api/v3/exchangeInfo";
const DEFAULT_TIMEOUT_MS = 12_000;

const EXCHANGE_PROVIDER_BY_HOST: Readonly<Record<string, PublicExchangeId>> = {
  "data-api.binance.vision": "binance",
  "api.bybit.com": "bybit",
  "www.okx.com": "okx",
  "api.bitget.com": "bitget",
  "api.gateio.ws": "gate",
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

export type JsonRecord = Record<string, unknown>;

export function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function stringValue(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

export function numberValue(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Charts use epoch seconds. Gate already supplies seconds, other public venues use ms. */
export function exchangeTimeSeconds(provider: PublicExchangeId, timestamp: unknown): number {
  const raw = numberValue(timestamp);
  return Math.floor(provider === "gate" ? raw : raw / 1000);
}

export async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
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
    if (!response.headers.get("content-type")?.toLowerCase().includes("json")) {
      throw new Error("Public market-data endpoint did not return JSON");
    }
    return await response.json() as unknown;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", forwardAbort);
  }
}

export function assertExchangeSuccess(provider: PublicExchangeId, payload: unknown): void {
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
  if (provider === "gate" && root?.label != null) {
    throw new Error(`Gate public API: ${stringValue(root.message) || stringValue(root.label) || "request failed"}`);
  }
}
