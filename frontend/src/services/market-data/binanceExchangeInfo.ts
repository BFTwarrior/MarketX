/**
 * Binance spot `exchangeInfo` tick-size lookup.
 *
 * One symbol per request (small payload) with an in-memory cache: the display
 * precision must come from the exchange's real `PRICE_FILTER.tickSize`, never
 * from `baseAssetPrecision`/`quotePrecision`/`pricePrecision`. Those fields
 * describe quantity/quote rounding, not how a price is printed.
 *
 * The lookup never throws. A blocked network, a delisted symbol or a malformed
 * payload all resolve to `null`, which leaves the caller on its existing
 * fallback precision instead of blanking the UI.
 */
import { tickSizeDecimals } from "../../utils/pricePrecision";
import { isRecord } from "../../utils/isRecord";

export interface BinanceSpotTickSize {
  tickSize: number;
  decimals: number;
}

export interface BinanceExchangeInfoOptions {
  /** Injected in tests; defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Injected clock for cache-cooldown tests. */
  now?: () => number;
}

export const BINANCE_EXCHANGE_INFO_URL =
  "https://data-api.binance.vision/api/v3/exchangeInfo";

export const DEFAULT_TICK_SIZE_TIMEOUT_MS = 8000;

/** Do not hammer a symbol that just failed (offline machines, delisted pairs). */
const FAILURE_COOLDOWN_MS = 60_000;

const tickSizeCache = new Map<string, BinanceSpotTickSize>();
const cooldownUntil = new Map<string, number>();
const inflight = new Map<string, Promise<BinanceSpotTickSize | null>>();

export async function fetchBinanceSpotTickSize(
  providerSymbol: string,
  options: BinanceExchangeInfoOptions = {},
): Promise<BinanceSpotTickSize | null> {
  const symbol = providerSymbol.trim().toUpperCase();
  if (!symbol) return null;

  const cached = tickSizeCache.get(symbol);
  if (cached) return cached;

  const now = options.now ?? Date.now;
  const blockedUntil = cooldownUntil.get(symbol);
  if (blockedUntil != null && now() < blockedUntil) return null;

  const running = inflight.get(symbol);
  if (running) return running;

  const task = requestTickSize(symbol, options).then(
    (result) => {
      inflight.delete(symbol);
      if (result) {
        tickSizeCache.set(symbol, result);
        cooldownUntil.delete(symbol);
      } else {
        cooldownUntil.set(symbol, now() + FAILURE_COOLDOWN_MS);
      }
      return result;
    },
    () => {
      // `requestTickSize` already swallows errors; this keeps the cache map
      // consistent if that ever changes.
      inflight.delete(symbol);
      cooldownUntil.set(symbol, now() + FAILURE_COOLDOWN_MS);
      return null;
    },
  );
  inflight.set(symbol, task);
  return task;
}

export function clearBinanceTickSizeCache(): void {
  tickSizeCache.clear();
  cooldownUntil.clear();
  inflight.clear();
}

/** Parse the tick size out of an `exchangeInfo` payload. */
export function parseExchangeInfoTickSize(
  payload: unknown,
  expectedSymbol?: string,
): BinanceSpotTickSize | null {
  if (!isRecord(payload) || !Array.isArray(payload.symbols)) return null;
  const wanted = expectedSymbol?.trim().toUpperCase();
  const entry = payload.symbols.find(
    (candidate): candidate is Record<string, unknown> =>
      isRecord(candidate) &&
      typeof candidate.symbol === "string" &&
      (wanted ? candidate.symbol.toUpperCase() === wanted : true),
  );
  if (!entry || !Array.isArray(entry.filters)) return null;
  const priceFilter = entry.filters.find(
    (filter): filter is Record<string, unknown> =>
      isRecord(filter) && filter.filterType === "PRICE_FILTER",
  );
  const rawTickSize = priceFilter?.tickSize;
  if (typeof rawTickSize !== "string" && typeof rawTickSize !== "number") {
    return null;
  }
  const tickSize = Number(rawTickSize);
  const decimals = tickSizeDecimals(rawTickSize);
  if (decimals == null || !Number.isFinite(tickSize) || tickSize <= 0) {
    return null;
  }
  return { tickSize, decimals };
}

async function requestTickSize(
  symbol: string,
  options: BinanceExchangeInfoOptions,
): Promise<BinanceSpotTickSize | null> {
  const fetchImpl =
    options.fetchImpl ??
    (typeof fetch === "function" ? fetch : undefined);
  if (!fetchImpl) return null;

  const timeoutMs =
    Number.isFinite(options.timeoutMs) && Number(options.timeoutMs) > 0
      ? Number(options.timeoutMs)
      : DEFAULT_TICK_SIZE_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(
      new DOMException("Binance exchangeInfo request timed out", "TimeoutError"),
    );
  }, timeoutMs);
  try {
    const response = await fetchImpl(
      `${BINANCE_EXCHANGE_INFO_URL}?symbol=${encodeURIComponent(symbol)}`,
      { signal: controller.signal },
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as unknown;
    return parseExchangeInfoTickSize(payload, symbol);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
