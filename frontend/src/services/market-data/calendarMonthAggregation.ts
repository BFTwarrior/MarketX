/**
 * Monthly bar aggregation: merge N consecutive 1M bars into one.
 *
 * 1M is a native MT5 period (TIMEFRAME_MN1), so 3M / 6M / 12M need no new data
 * source and no backend work: fetch the existing 1M bars, take the first open,
 * the highest high, the lowest low, the last close and the summed volume, and
 * draw that as one candle.
 *
 * The only rule that needs care is grouping. A month is 28–31 days, so the
 * generic fixed-width aggregator (`bars × baseSeconds`) cannot express it: "3M =
 * 90 days" puts February in the wrong quarter. Grouping by calendar month index
 * costs three lines and is exact.
 */

import type { MarketCandle } from "@/types";

/** Month widths the menu lists. */
export const CALENDAR_MONTH_TARGETS = [3, 6, 12] as const;
export type CalendarMonthTarget = (typeof CALENDAR_MONTH_TARGETS)[number];

/** UTC month index of an epoch-second timestamp. */
export function monthIndex(timeSeconds: number): number {
  const date = new Date(timeSeconds * 1000);
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
}

/** Epoch seconds of the first instant of a month index. */
export function monthStartSeconds(index: number): number {
  return Date.UTC(Math.floor(index / 12), index % 12, 1) / 1000;
}

/** First month of the group a month belongs to; anchored so quarters start in January. */
export function calendarBucketStart(index: number, width: number): number {
  if (!Number.isSafeInteger(width) || width < 2 || 12 % width !== 0) {
    throw new RangeError(`month width must divide 12, got ${width}`);
  }
  return Math.floor(index / width) * width;
}

export function isCalendarMonthTarget(width: number): width is CalendarMonthTarget {
  return (CALENDAR_MONTH_TARGETS as readonly number[]).includes(width);
}

/**
 * Merge 1M bars into `width`-month bars.
 *
 * A group is emitted only when every month in it is present — same rule as the
 * rest of the aggregation layer, no invented bars. The one exception is the
 * still-forming last group, emitted with `closed: false` so the live candle
 * keeps updating.
 */
export function aggregateCalendarMonths(
  candles: readonly MarketCandle[],
  width: number,
): MarketCandle[] {
  if (!isCalendarMonthTarget(width)) {
    throw new RangeError(`unsupported month width ${width}`);
  }

  // Keyed by month so a re-sent month is a revision, not a second bar.
  const byMonth = new Map<number, MarketCandle>();
  for (const candle of candles) {
    if (
      !Number.isFinite(candle.time) ||
      !Number.isFinite(candle.open) ||
      !Number.isFinite(candle.high) ||
      !Number.isFinite(candle.low) ||
      !Number.isFinite(candle.close) ||
      !Number.isFinite(candle.volume)
    ) continue;
    byMonth.set(monthIndex(candle.time), candle);
  }

  const months = [...byMonth.keys()].sort((a, b) => a - b);
  const result: MarketCandle[] = [];
  let index = 0;
  while (index < months.length) {
    const start = calendarBucketStart(months[index]!, width);
    const group: MarketCandle[] = [];
    while (index < months.length && calendarBucketStart(months[index]!, width) === start) {
      group.push(byMonth.get(months[index]!)!);
      index += 1;
    }

    const complete =
      group.length === width &&
      group.every((bar, offset) => monthIndex(bar.time) === start + offset);
    // A short trailing group is the live candle; a short group anywhere else is
    // a hole and gets dropped.
    const liveIncomplete =
      index === months.length &&
      group.length < width &&
      group[group.length - 1]?.closed === false &&
      group.every((bar, offset) => monthIndex(bar.time) === start + offset);
    if (!complete && !liveIncomplete) continue;

    result.push({
      time: monthStartSeconds(start),
      open: group[0]!.open,
      high: Math.max(...group.map((bar) => bar.high)),
      low: Math.min(...group.map((bar) => bar.low)),
      close: group[group.length - 1]!.close,
      volume: group.reduce((sum, bar) => sum + bar.volume, 0),
      closed: complete && group.every((bar) => bar.closed !== false),
    });
  }
  return result;
}

/** How many 1M bars to fetch for `targetBars` aggregated bars, plus one spare group. */
export function calendarSourceBudget(width: CalendarMonthTarget, targetBars: number): number {
  if (!Number.isSafeInteger(targetBars) || targetBars < 1) {
    throw new RangeError("targetBars must be a positive integer");
  }
  return targetBars * width + width;
}
