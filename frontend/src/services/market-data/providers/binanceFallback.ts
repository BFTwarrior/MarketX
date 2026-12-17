import type { MarketDataListener, Timeframe } from "@/types";
import {
  BINANCE_REST_FALLBACK_LIMIT,
  BINANCE_REST_KLINES_URL,
  binanceRestKlineToCandle,
} from '../binanceRestKline';

interface PollOptions {
  controller: AbortController;
  streams: ReadonlySet<string>;
  intervals: Record<string, Timeframe>;
  canonical: (providerSymbol: string) => string;
  emit: MarketDataListener;
  missing?: (symbol: string, timeframe: Timeframe) => void;
  current: () => boolean;
}

async function requestStream(stream: string, options: PollOptions) {
  const match = /^([a-z0-9]+)@kline_([a-zA-Z0-9]+)$/.exec(stream);
  if (!match) return false;
  const timeframe = options.intervals[match[2]];
  if (!timeframe) return false;
  const providerSymbol = match[1].toUpperCase();
  const symbol = options.canonical(providerSymbol);
  const active = () => options.current() && options.streams.has(stream);
  const { signal } = options.controller;
  let delivered = false;
  try {
    const params = new URLSearchParams({
      symbol: providerSymbol, interval: match[2], limit: String(BINANCE_REST_FALLBACK_LIMIT),
    });
    const response = await fetch(BINANCE_REST_KLINES_URL + "?" + params, { cache: "no-store", signal });
    const rows: unknown = response.ok ? await response.json() : null;
    if (!active() || signal.aborted || !Array.isArray(rows)) return false;
    for (const row of rows) {
      if (!Array.isArray(row)) continue;
      const candle = binanceRestKlineToCandle(row, Date.now());
      if (!candle) continue;
      delivered = true;
      options.emit({ type: "candle", provider: "binance", symbol, timeframe, candle });
    }
    return delivered;
  } catch {
    return false;
  } finally {
    if (!delivered && active()) options.missing?.(symbol, timeframe);
  }
}

/** Timeouts count as missing data. Closing or switching to the socket cancels reporting. */
export async function pollFallbackStreams(options: PollOptions) {
  const timer = setTimeout(() => options.controller.abort(), 8_000);
  try {
    const results = await Promise.all([...options.streams].map(stream => requestStream(stream, options)));
    return results.some(Boolean);
  } finally {
    clearTimeout(timer);
  }
}
