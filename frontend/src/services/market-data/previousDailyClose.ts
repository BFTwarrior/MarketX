import type { MarketCandle } from "@/types";
import { binanceRestKlineToCandle, BINANCE_REST_KLINES_URL } from "./binanceRestKline";
import { fetchPublicExchangeCandles } from "./publicCandleHistory";
import { fetchJson, type PublicExchangeId } from "./publicExchangeTransport";

const DAY = 86_400;

export function previousDailyClose(bars: readonly MarketCandle[], now: number) {
  // Anchor to the venue's current daily bar. Some venues roll over outside UTC midnight.
  const current = bars.find(bar => bar.time <= now && now < bar.time + DAY);
  if (!current) return;
  const previous = bars.find(bar => bar.time === current.time - DAY);
  if (!previous?.closed || !Number.isFinite(previous.close) || previous.close <= 0) return;
  return { value: previous.close, expires: (current.time + DAY) * 1000 };
}

async function binanceDays(symbol: string, signal: AbortSignal) {
  const params = new URLSearchParams({ symbol, interval: "1d", limit: "2" });
  const raw = await fetchJson(BINANCE_REST_KLINES_URL + "?" + params, signal);
  if (!Array.isArray(raw)) return [];
  const now = Date.now();
  return raw.map(row => binanceRestKlineToCandle(row, now)).filter(bar => bar !== null);
}

// Bound the extra requests independently of the chart and watchlist quote feeds.
const pending = new Set<Promise<unknown>>();

export async function loadPreviousClose(provider: PublicExchangeId, symbol: string, signal: AbortSignal) {
  while (!signal.aborted && pending.size >= 3) {
    await Promise.race(pending).catch(() => undefined);
  }
  if (signal.aborted) return;
  const request = provider === "binance"
    ? binanceDays(symbol, signal)
    : fetchPublicExchangeCandles(provider, symbol, "1D", 2, undefined, signal);
  pending.add(request);
  try {
    return previousDailyClose(await request, Math.floor(Date.now() / 1000));
  } finally {
    pending.delete(request);
  }
}
