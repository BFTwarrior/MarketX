import type { MarketCandle } from "@/types";

type HistoryPageFreshness = {
  freshnessKnown?: boolean;
  minimumFreshBarTime?: number;
  lastBarTime?: number;
};

/**
 * Re-express an MT5 base-window freshness threshold on the aggregated grid.
 *
 * The last aggregated bar always opens at or before the base page's last bar:
 * a 7m bucket may start up to six minutes earlier, and an incomplete current
 * bucket is dropped entirely. Copying the 1m `minimumFreshBarTime` unchanged
 * would therefore compare a 1m timestamp with a 7m bar open and mark a genuinely
 * fresh page stale. Shifting the threshold by the same offset as `lastBarTime`
 * preserves the base page's verdict without inventing freshness.
 */
export function aggregateMinimumFreshBarTime(
  page: HistoryPageFreshness | undefined,
  aggregatedLastBarTime: number,
): number | undefined {
  if (!page) return undefined;
  const minimum = page.minimumFreshBarTime;
  if (
    page.freshnessKnown !== true ||
    typeof minimum !== "number" ||
    !Number.isFinite(minimum)
  ) {
    return minimum;
  }
  const baseLastBarTime = page.lastBarTime;
  if (typeof baseLastBarTime !== "number" || !Number.isFinite(baseLastBarTime)) {
    return minimum;
  }
  return minimum + (aggregatedLastBarTime - baseLastBarTime);
}

export function dedupeAscending(candles: readonly MarketCandle[]): MarketCandle[] {
  const map = new Map<number, MarketCandle>();
  for (const c of candles) map.set(c.time, c);
  return [...map.values()].sort((a, b) => a.time - b.time);
}

export function parseTwelveDataTime(dt: string): number {
  const iso = dt.includes(" ") ? `${dt.replace(" ", "T")}Z` : `${dt}T00:00:00Z`;
  return Math.floor(Date.parse(iso) / 1000);
}

export function isoFromSeconds(sec: number): string {
  return new Date(sec * 1000).toISOString().slice(0, 19).replace("T", " ");
}

export function toClosedHistoryCandles(
  candles: readonly Pick<MarketCandle, "time" | "open" | "high" | "low" | "close" | "volume">[],
): MarketCandle[] {
  return candles.map((candle) => ({
    time: candle.time,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    volume: candle.volume,
    closed: true,
  }));
}
