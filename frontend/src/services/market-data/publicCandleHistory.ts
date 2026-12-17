import { TF_SECONDS, type MarketCandle, type Timeframe } from "@/types";
import { aggregateCandles } from "./timeframeAggregation";
import {
  API_BASE, asArray, asRecord, assertExchangeSuccess, exchangeTimeSeconds,
  fetchJson, numberValue, type PublicExchangeId,
} from "./publicExchangeTransport";

type Venue = Exclude<PublicExchangeId, "binance">;

const NATIVE_INTERVALS: Readonly<Record<Venue, Readonly<Record<string, string>>>> = {
  bybit: { "1m": "1", "3m": "3", "5m": "5", "15m": "15", "30m": "30", "1H": "60", "2H": "120", "4H": "240", "1D": "D", "1W": "W", "1M": "M" },
  okx: { "1m": "1m", "3m": "3m", "5m": "5m", "15m": "15m", "30m": "30m", "1H": "1H", "2H": "2H", "4H": "4H", "1D": "1D", "1W": "1W", "1M": "1M" },
  bitget: { "1m": "1m", "3m": "3m", "5m": "5m", "15m": "15m", "30m": "30m", "1H": "1H", "4H": "4H", "1D": "1D", "1W": "1W", "1M": "1M" },
  gate: { "1m": "1m", "5m": "5m", "15m": "15m", "30m": "30m", "1H": "1h", "4H": "4h", "1D": "1d", "1W": "7d", "1M": "30d" },
};

function candleRows(provider: Venue, payload: unknown): unknown[] {
  const root = asRecord(payload);
  if (provider === "gate") return asArray(payload);
  return provider === "bybit"
    ? asArray(asRecord(root?.result)?.list)
    : asArray(root?.data);
}

function candleFromRow(
  provider: Venue,
  value: unknown,
  timeframe: Timeframe,
): MarketCandle | null {
  if (!Array.isArray(value) || value.length < 6) return null;
  const row = value;
  // Gate orders columns as [time, quote volume, close, high, low, open, base volume, closed].
  const gate = provider === "gate";
  const time = exchangeTimeSeconds(provider, row[0]);
  const open = numberValue(row[gate ? 5 : 1]);
  const high = numberValue(row[gate ? 3 : 2]);
  const low = numberValue(row[gate ? 4 : 3]);
  const close = numberValue(row[gate ? 2 : 4]);
  const volume = numberValue(row[gate ? 6 : 5]);
  if (time <= 0 || Math.min(open, low, close) <= 0 || volume < 0 ||
      high < Math.max(open, close) || low > Math.min(open, close)) return null;
  const confirmed = provider === "okx" && row[8] != null
    ? String(row[8]) === "1"
    : provider === "gate" && row[7] != null
      ? String(row[7]) === "true"
      : undefined;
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

function gateWindow(params: URLSearchParams, timeframe: Timeframe, count: number, beforeMs?: number) {
  if (beforeMs == null) {
    params.set("limit", String(count));
    return;
  }
  // The UI cursor is exclusive, Gate's "to" is inclusive. Never mix limit and a range.
  const end = Math.ceil(beforeMs / 1000) - 1;
  let start = end + 1 - count * TF_SECONDS[timeframe];
  if (timeframe === "1M") {
    const month = new Date(end * 1000);
    start = Date.UTC(month.getUTCFullYear(), month.getUTCMonth() - count + 1, 1) / 1000;
  }
  params.set("from", String(Math.max(0, start)));
  params.set("to", String(end));
}

function candlesUrl(
  provider: Venue,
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
  if (provider === "gate") {
    const params = new URLSearchParams({ currency_pair: symbol, interval });
    gateWindow(params, timeframe, limit, beforeMs);
    return `${API_BASE.gate}/api/v4/spot/candlesticks?${params}`;
  }
  const params = new URLSearchParams({ category: "SPOT", symbol, interval, limit: String(limit) });
  if (beforeMs) params.set("endTime", String(beforeMs));
  const path = historical ? "history-candles" : "candles";
  return `${API_BASE.bitget}/api/v3/market/${path}?${params}`;
}

interface CandleRequest {
  provider: Venue;
  symbol: string;
  timeframe: Timeframe;
  limit: number;
  before?: number;
  signal?: AbortSignal;
}

async function loadNativePage(request: CandleRequest): Promise<MarketCandle[]> {
  const { provider, symbol, timeframe, limit, before, signal } = request;
  const byTime = new Map<number, MarketCandle>();
  const canSwitch = provider === "okx" || provider === "bitget";
  const cutoff = Date.now() - (provider === "okx" ? 2 : 90) * 86_400_000;
  let cursor = before == null ? undefined : before * 1000;
  let previousOldest = Infinity;
  while (byTime.size < limit && (cursor == null || cursor > 0)) {
    const historical = canSwitch && cursor != null && cursor <= cutoff;
    const pageCap = provider === "okx" ? 300 : provider === "bitget" && historical ? 100 : 1000;
    const count = Math.min(limit - byTime.size, pageCap);
    const url = candlesUrl(provider, symbol, timeframe, count, cursor, historical);
    const payload = await fetchJson(url, signal);
    assertExchangeSuccess(provider, payload);
    const rows = candleRows(provider, payload);
    let oldest = Infinity;
    for (const row of rows) {
      const bar = candleFromRow(provider, row, timeframe);
      if (!bar || (before != null && bar.time >= before)) continue;
      oldest = Math.min(oldest, bar.time);
      byTime.set(bar.time, bar);
    }
    if (rows.length < count && canSwitch && !historical) {
      cursor = cutoff;
      continue;
    }
    if (oldest >= previousOldest || rows.length < count) break;
    previousOldest = oldest;
    cursor = oldest * 1000 - (provider === "bybit" || provider === "bitget" ? 1 : 0);
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time).slice(-limit);
}

function sourceFor(provider: Venue, timeframe: Timeframe) {
  if (timeframe === "3m" && provider === "gate") return { interval: "1m", count: 3 } as const;
  if (timeframe === "2H" && (provider === "gate" || provider === "bitget")) {
    return { interval: "1H", count: 2 } as const;
  }
}

/** Both historical loading and polling ask for target bars through this entry point. */
export async function fetchPublicExchangeCandles(
  provider: Venue, symbol: string, timeframe: Timeframe, limit: number, before?: number, signal?: AbortSignal,
): Promise<MarketCandle[]> {
  if (!Number.isSafeInteger(limit) || limit <= 0) return [];
  const source = sourceFor(provider, timeframe);
  if (!source) return loadNativePage({ provider, symbol, timeframe, limit, before, signal });

  // Include enough leading bars to discard a misaligned first bucket. A historical
  // page ends at the previous bucket boundary, even if the cursor is inside a bar.
  const width = TF_SECONDS[timeframe];
  const end = before == null ? undefined : Math.ceil(before / width) * width;
  const bars = await loadNativePage({
    provider, symbol, signal, before: end, timeframe: source.interval,
    limit: limit * source.count + (end == null ? source.count - 1 : 0),
  });
  return aggregateCandles(bars, source.count, TF_SECONDS[source.interval]).slice(-limit);
}
