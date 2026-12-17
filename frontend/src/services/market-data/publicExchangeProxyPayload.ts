import type { PublicExchangeUpstreamPlan } from "./publicExchangeProxyProtocol.ts";

const BINANCE_TICKER_KEYS = [
  "symbol", "lastPrice", "priceChange", "priceChangePercent", "openPrice",
  "highPrice", "lowPrice", "volume", "quoteVolume", "bidPrice", "askPrice",
  "closeTime", "prevClosePrice",
] as const;

function asObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function arrayValue(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function selectFields(
  source: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> {
  const selected: Record<string, unknown> = {};
  for (const key of keys) selected[key] = source[key];
  return selected;
}

function isPriceFilter(value: unknown): boolean {
  return asObject(value)?.filterType === "PRICE_FILTER";
}

function compactInstrumentCatalog(payload: unknown): unknown {
  const symbols = arrayValue(asObject(payload)?.symbols).flatMap(value => {
    const instrument = asObject(value);
    if (!instrument) return [];
    const summary = selectFields(instrument, [
      "symbol",
      "baseAsset",
      "quoteAsset",
      "status",
      "isSpotTradingAllowed",
    ]);
    summary.filters = arrayValue(instrument.filters).filter(isPriceFilter);
    return [summary];
  });
  return { symbols };
}

function compactTickerList(payload: unknown): unknown[] {
  const result: Record<string, unknown>[] = [];
  for (const candidate of arrayValue(payload)) {
    const ticker = asObject(candidate);
    if (ticker) result.push(selectFields(ticker, BINANCE_TICKER_KEYS));
  }
  return result;
}

/** Keep only the fields consumed by the legacy Binance catalog and ticker readers. */
export function compactPublicExchangePayload(
  plan: Pick<PublicExchangeUpstreamPlan, "provider" | "endpoint">,
  payload: unknown,
  successful: boolean,
): unknown {
  if (!successful || plan.provider !== "binance") return payload;
  switch (plan.endpoint) {
    case "/api/v3/exchangeInfo":
      return compactInstrumentCatalog(payload);
    case "/api/v3/ticker/24hr":
      return compactTickerList(payload);
    default:
      return payload;
  }
}
