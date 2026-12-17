/** Public exchange wire rules shared by the Vite and legacy Next adapters. */
export const PUBLIC_EXCHANGE_PROXY_PATH = "/api/market-data/public-exchange";

export type PublicExchangeProxyId = "binance" | "bybit" | "okx" | "bitget" | "gate";

export interface PublicExchangeUpstreamPlan {
  provider: PublicExchangeProxyId;
  endpoint: string;
  upstream: URL;
}

type EndpointRule = readonly [PublicExchangeProxyId, string, ...string[]];

const UPSTREAM_ORIGINS: Readonly<Record<PublicExchangeProxyId, string>> = {
  binance: "https://data-api.binance.vision",
  bybit: "https://api.bybit.com",
  okx: "https://www.okx.com",
  bitget: "https://api.bitget.com",
  gate: "https://api.gateio.ws",
};

const ENDPOINT_RULES: readonly EndpointRule[] = [
  ["binance", "/api/v3/exchangeInfo"],
  ["binance", "/api/v3/ticker/24hr"],
  ["binance", "/api/v3/klines", "symbol", "interval", "limit", "startTime", "endTime"],
  ["bybit", "/v5/market/instruments-info", "category", "limit"],
  ["bybit", "/v5/market/tickers", "category"],
  ["bybit", "/v5/market/kline", "category", "symbol", "interval", "limit", "end"],
  ["okx", "/api/v5/public/instruments", "instType"],
  ["okx", "/api/v5/market/tickers", "instType"],
  ["okx", "/api/v5/market/candles", "instId", "bar", "limit", "after"],
  ["okx", "/api/v5/market/history-candles", "instId", "bar", "limit", "after"],
  ["bitget", "/api/v3/market/instruments", "category"],
  ["bitget", "/api/v3/market/tickers", "category"],
  ["bitget", "/api/v3/market/candles", "category", "symbol", "interval", "limit", "endTime"],
  ["bitget", "/api/v3/market/history-candles", "category", "symbol", "interval", "limit", "endTime"],
  ["gate", "/api/v4/spot/currency_pairs"],
  ["gate", "/api/v4/spot/tickers", "currency_pair"],
  ["gate", "/api/v4/spot/candlesticks", "currency_pair", "interval", "limit", "from", "to"],
];

const SAFE_VALUE = /^[A-Za-z0-9._:-]{1,80}$/;

export class PublicExchangeRequestError extends Error {
  constructor(message = "Invalid public exchange request.") {
    super(message);
    this.name = "PublicExchangeRequestError";
  }
}

function isProvider(value: string | null): value is PublicExchangeProxyId {
  return value === "binance" ||
    value === "bybit" ||
    value === "okx" ||
    value === "bitget" ||
    value === "gate";
}

function allowedParameters(provider: PublicExchangeProxyId, endpoint: string): readonly string[] | null {
  const rule = ENDPOINT_RULES.find(([venue, path]) => venue === provider && path === endpoint);
  return rule ? rule.slice(2) : null;
}

function validateParameter(key: string, value: string, allowed: readonly string[]): void {
  if (!allowed.includes(key) || !SAFE_VALUE.test(value)) {
    throw new PublicExchangeRequestError();
  }
  if (key === "limit") {
    const numericLimit = Number(value);
    if (!Number.isInteger(numericLimit) || numericLimit < 1 || numericLimit > 1000) {
      throw new PublicExchangeRequestError();
    }
  }
}

/** Resolve a same-origin request to its single fixed upstream destination. */
export function buildPublicExchangeUpstream(
  requestUrl: URL,
  method = "GET",
): PublicExchangeUpstreamPlan {
  if (method.toUpperCase() !== "GET" || requestUrl.pathname !== PUBLIC_EXCHANGE_PROXY_PATH) {
    throw new PublicExchangeRequestError();
  }

  const provider = requestUrl.searchParams.get("provider");
  const endpoint = requestUrl.searchParams.get("path");
  if (!isProvider(provider) || !endpoint || endpoint.length > 80) {
    throw new PublicExchangeRequestError();
  }

  const allowed = allowedParameters(provider, endpoint);
  if (!allowed) throw new PublicExchangeRequestError();

  const upstream = new URL(endpoint, UPSTREAM_ORIGINS[provider]);
  const seenKeys = new Set<string>();
  for (const [key, value] of requestUrl.searchParams) {
    if (key === "provider" || key === "path") {
      if (seenKeys.has(key)) throw new PublicExchangeRequestError();
      seenKeys.add(key);
      continue;
    }
    validateParameter(key, value, allowed);
    if (seenKeys.has(key)) throw new PublicExchangeRequestError();
    seenKeys.add(key);
    upstream.searchParams.set(key, value);
  }

  return { provider, endpoint, upstream };
}
