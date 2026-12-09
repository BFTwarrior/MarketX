import type { Candle } from "@/types";
import { intrabarPoints } from "./intrabarPath";
import { isValidSeries, type NonTimeDirection, type NonTimeSourceRef } from "./nonTimeTypes";

/**
 * Range conversion.
 *
 * TradingView's Range bar rule set:
 *
 * 1. A bar has a FIXED height of `rangeSize`: `high - low === rangeSize` for
 *    every bar. That is what distinguishes Range bars from Renko (which fixes
 *    the body, not the extreme-to-extreme span).
 * 2. A bar closes the instant price has travelled `rangeSize` from its open —
 *    intrabar, not at the candle close. So one time candle can produce several
 *    Range bars, and a slow stretch of candles can produce none.
 * 3. Bar direction is decided by which side the move completes on: open is
 *    always one end of the range, close the other.
 * 4. Consecutive bars are contiguous: a bar opens exactly where the previous
 *    one closed.
 * 5. The x axis advances one slot per finished bar.
 *
 * `rangeSizeType` mirrors the other converters: fixed price, ATR multiple, or
 * percentage of price.
 *
 * Implementation note (assumption): the feed is OHLC-only, so intrabar order is
 * reconstructed by `intrabarPath` (direction-first). A single tick that jumps
 * across several range boundaries is walked one boundary at a time, so a gap
 * still produces the full run of bars instead of collapsing into one.
 */

export type RangeBarSizeType = "traditional" | "atr" | "percentage";

export interface RangeBar extends NonTimeSourceRef {
  /** 1-based index of the bar. */
  index: number;
  open: number;
  close: number;
  high: number;
  low: number;
  direction: NonTimeDirection;
}

export interface RangeOptions {
  rangeSize: number;
  rangeSizeType?: RangeBarSizeType;
}

function averageTrueRange(candles: readonly Candle[], length: number): number {
  if (candles.length < 2 || length < 1) return 0;
  const from = Math.max(1, candles.length - length);
  let sum = 0;
  let count = 0;
  for (let i = from; i < candles.length; i += 1) {
    const candle = candles[i];
    const previous = candles[i - 1];
    sum += Math.max(
      candle.high - candle.low,
      Math.abs(candle.high - previous.close),
      Math.abs(candle.low - previous.close),
    );
    count += 1;
  }
  return count === 0 ? 0 : sum / count;
}

export function resolveRangeSize(
  candles: readonly Candle[],
  options: RangeOptions,
): number {
  const type = options.rangeSizeType ?? "traditional";
  if (!Number.isFinite(options.rangeSize) || options.rangeSize <= 0) return 0;
  if (type === "atr") return averageTrueRange(candles, Math.max(1, Math.round(options.rangeSize)));
  if (type === "percentage") {
    const last = candles[candles.length - 1];
    if (!last || !Number.isFinite(last.close)) return 0;
    return (last.close * options.rangeSize) / 100;
  }
  return options.rangeSize;
}

export function rangeBars(
  candles: readonly Candle[],
  options: RangeOptions,
): RangeBar[] {
  const rangeSize = resolveRangeSize(candles, options);
  if (!isValidSeries(candles, rangeSize)) return [];

  const bars: RangeBar[] = [];
  /** Open of the bar currently being built; null before the first tick. */
  let barOpen: number | null = null;

  for (const point of intrabarPoints(candles)) {
    if (barOpen === null) {
      barOpen = point.price;
      continue;
    }
    // Walk every range boundary this tick crosses, not just the first one, so
    // a gap of N ranges still yields N bars.
    let cursor: number = barOpen;
    let guard = 0;
    while (guard < 1_000_000) {
      guard += 1;
      const up: boolean = point.price >= cursor;
      const boundary: number = up ? cursor + rangeSize : cursor - rangeSize;
      const filled: boolean = up ? point.price >= boundary : point.price <= boundary;
      if (!filled) break;
      bars.push({
        index: bars.length + 1,
        open: cursor,
        close: boundary,
        high: Math.max(cursor, boundary),
        low: Math.min(cursor, boundary),
        direction: up ? 1 : -1,
        sourceIndex: point.sourceIndex,
        sourceTime: point.sourceTime,
      });
      cursor = boundary;
    }
    barOpen = cursor;
  }

  return bars;
}

/** Range bars as OHLC boxes for a candlestick-shaped series. */
export function rangeBoxes(bars: readonly RangeBar[]): {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}[] {
  return bars.map((bar) => ({
    time: bar.sourceTime,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
  }));
}
