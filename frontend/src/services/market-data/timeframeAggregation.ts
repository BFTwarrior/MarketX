import { deriveAggregationPlan, TF_SECONDS, type MarketCandle } from "@/types";
import type { Timeframe } from "@/types";
import { aggregateCalendarMonths } from "./calendarMonthAggregation";

const aggregationSources = new Map<string, Map<number, MarketCandle>>();

interface AggregationSource {
  timeframe: Timeframe;
  bars: number;
  /**
   * Set for calendar-month targets, where `bars` is a *month count* rather than
   * a count of fixed-width base bars. Callers that size a provider request must
   * use it to know that `bars × base seconds` is not the target duration.
   */
  calendarMonths?: number;
}

/**
 * Intervals with an explicit aggregation source.
 *
 * "2m" and "10m" are no longer default-menu catalog entries, but both are still
 * valid custom widths; keeping their explicit 1m sources preserves the previous
 * bar resolution instead of letting the generic planner pick a coarser base.
 */
const CATALOG_AGGREGATION_SOURCE: Record<string, AggregationSource> = {
  "2m": { timeframe: "1m", bars: 2 },
  "10m": { timeframe: "1m", bars: 10 },
  "45m": { timeframe: "5m", bars: 9 },
  "3H": { timeframe: "5m", bars: 36 },
};

/**
 * Month targets are deliberately absent from the table above.
 *
 * `AggregationSource` means a *fixed* bucket (`bars × base seconds`), and no
 * fixed second-width is a calendar month: "3M = 90 days" puts February in the
 * wrong bucket and drifts every year. These widths are routed to
 * `aggregateCalendarMonths` instead, and `deriveAggregationSource` must keep
 * declining them so the generic planner cannot pick a 30-day approximation.
 */
const CALENDAR_MONTH_WIDTHS: Readonly<Record<string, number>> = {
  "3M": 3,
  "6M": 6,
  "12M": 12,
};

/** Calendar-month width for a timeframe, or null when it is not a month target. */
export function calendarMonthWidthFor(timeframe: string): number | null {
  return CALENDAR_MONTH_WIDTHS[timeframe] ?? null;
}

/**
 * Derive the base interval and bar count for a width that is not in the catalog.
 *
 * Delegates to `deriveAggregationPlan` so the arithmetic lives in a
 * dependency-free module that the unit-test build can load.
 */
function deriveAggregationSource(timeframe: string): AggregationSource | undefined {
  // Month targets bucket by calendar month, not by a fixed width. They still
  // need a provider source (1M) so the history path fetches the right bars, but
  // the `bars` count is a month count and is flagged as such.
  const months = calendarMonthWidthFor(timeframe);
  if (months !== null) {
    return { timeframe: "1M", bars: months, calendarMonths: months };
  }
  const plan = deriveAggregationPlan(timeframe);
  return plan ? { timeframe: plan.base, bars: plan.bars } : undefined;
}

/**
 * Aggregation plan per timeframe.
 *
 * A proxy rather than a plain table: the four static entries only cover the
 * intervals the catalog ships with, so a custom "7m" chart would find no source,
 * never request a base interval, and render an empty pane. Deriving the missing
 * plans here means every existing call site (`HistoricalDataService` fetching,
 * `MarketDataService` subscribing) starts serving custom widths unchanged.
 */
export const AGGREGATED_TIMEFRAME_SOURCE: Readonly<Record<string, AggregationSource>> =
  new Proxy(CATALOG_AGGREGATION_SOURCE, {
    get(target, property, receiver) {
      if (typeof property !== "string") return Reflect.get(target, property, receiver);
      const catalogued = target[property];
      if (catalogued !== undefined) return catalogued;
      return deriveAggregationSource(property) as AggregationSource;
    },
    has(target, property) {
      if (typeof property !== "string") return Reflect.has(target, property);
      return target[property] !== undefined || deriveAggregationSource(property) !== undefined;
    },
  });

export function aggregateTimeframe(
  candles: readonly MarketCandle[],
  timeframe: Timeframe,
): MarketCandle[] {
  const calendarWidth = calendarMonthWidthFor(timeframe);
  if (calendarWidth !== null) {
    // Month targets bucket by calendar month index; see the module docblock of
    // calendarMonthAggregation.ts for why a fixed-second bucket cannot work.
    return aggregateCalendarMonths(candles, calendarWidth);
  }
  const source = AGGREGATED_TIMEFRAME_SOURCE[timeframe];
  if (!source) throw new Error(`No aggregation source for timeframe ${timeframe}`);
  const sourceSeconds = TF_SECONDS[source.timeframe];
  if (!sourceSeconds) {
    throw new Error(`Aggregation base ${source.timeframe} has no bar duration`);
  }
  return aggregateCandles(candles, source.bars, sourceSeconds);
}

export function seedTimeframeAggregationSource(
  symbol: string,
  timeframe: Timeframe,
  candles: readonly MarketCandle[],
): void {
  const key = `${symbol}:${timeframe}`;
  const source = aggregationSources.get(key) ?? new Map<number, MarketCandle>();
  for (const candle of candles) source.set(candle.time, candle);
  if (source.size > 50_000) {
    const oldest = [...source.keys()].sort((a, b) => a - b).slice(0, source.size - 50_000);
    for (const time of oldest) source.delete(time);
  }
  aggregationSources.set(key, source);
}

export function clearTimeframeAggregationSource(symbol: string): void {
  const prefix = `${symbol}:`;
  for (const key of aggregationSources.keys()) {
    if (key.startsWith(prefix)) aggregationSources.delete(key);
  }
}

export function updateAggregatedTimeframe(
  symbol: string,
  timeframe: Timeframe,
  sourceCandle: MarketCandle,
): MarketCandle | undefined {
  const config = AGGREGATED_TIMEFRAME_SOURCE[timeframe];
  if (!config) return undefined;
  seedTimeframeAggregationSource(symbol, config.timeframe, [sourceCandle]);
  const source = aggregationSources.get(`${symbol}:${config.timeframe}`);
  if (!source) return undefined;
  const aggregate = aggregateTimeframe([...source.values()], timeframe);
  return aggregate[aggregate.length - 1];
}

/**
 * Start of the bucket a source bar belongs to.
 *
 * Anchored to UTC midnight rather than the Unix epoch. For widths that divide a
 * day evenly the two agree, but a 7-minute bar does not: epoch alignment put
 * 00:00 into a bucket labelled 23:55 of the previous day, so the first bar of
 * every day carried the wrong date. Anchoring per day restarts the sequence at
 * midnight, which is what a chart expects.
 *
 * Two deliberate consequences:
 *
 *  - Widths wider than one day cannot use the daily anchor. Flooring the bar
 *    time to a day and then dividing by a width larger than that day always
 *    yields bucket zero, so a 3-day or 2-week target could never collect enough
 *    source bars. Those widths align to the Unix epoch instead, the only
 *    stable fixed-width anchor that exists for them.
 *  - For a width that does not divide 86,400 (7m is 205 buckets plus a
 *    5-minute remainder), the short end-of-day bucket is intentionally
 *    discarded by {@link aggregateCandles}. Publishing it would require
 *    inventing the missing source minutes; the next day restarts cleanly at
 *    00:00, which is what the chart's date axis expects.
 */
function bucketStart(time: number, bucketSeconds: number): number {
  const daySeconds = 86400;
  if (bucketSeconds > daySeconds) {
    return Math.floor(time / bucketSeconds) * bucketSeconds;
  }
  const anchor = Math.floor(time / daySeconds) * daySeconds;
  return anchor + Math.floor((time - anchor) / bucketSeconds) * bucketSeconds;
}

/**
 * Aggregate fixed-width UTC buckets from lower-timeframe candles.
 * Duplicate timestamps are revisions, so the last occurrence wins. A bucket is
 * emitted only when every expected source bar is present; partial or invented
 * bars never make a bucket look complete.
 */
export function aggregateCandles(
  candles: readonly MarketCandle[],
  sourceBarsPerTarget: number,
  sourceBarSeconds = 60,
): MarketCandle[] {
  if (
    !Number.isSafeInteger(sourceBarsPerTarget) || sourceBarsPerTarget < 1 ||
    !Number.isSafeInteger(sourceBarSeconds) || sourceBarSeconds < 1
  ) {
    throw new RangeError("aggregation widths must be positive integers");
  }

  const revisions = new Map<number, MarketCandle>();
  for (const candle of candles) {
    if (
      !Number.isFinite(candle.time) ||
      !Number.isFinite(candle.open) ||
      !Number.isFinite(candle.high) ||
      !Number.isFinite(candle.low) ||
      !Number.isFinite(candle.close) ||
      !Number.isFinite(candle.volume)
    ) continue;
    revisions.set(candle.time, candle);
  }

  const ordered = [...revisions.values()].sort((a, b) => a.time - b.time);
  const result: MarketCandle[] = [];
  let index = 0;
  while (index < ordered.length) {
    const first = ordered[index];
    const bucketSeconds = sourceBarsPerTarget * sourceBarSeconds;
    const bucketTime = bucketStart(first.time, bucketSeconds);
    const bucket: MarketCandle[] = [];
    while (
      index < ordered.length &&
      bucketStart(ordered[index].time, bucketSeconds) === bucketTime
    ) {
      bucket.push(ordered[index++]);
    }

    const partialLiveBucket =
      bucket.length < sourceBarsPerTarget &&
      bucket[bucket.length - 1]?.closed === false &&
      index === ordered.length;
    if (bucket.length !== sourceBarsPerTarget && !partialLiveBucket) continue;
    if (bucket.some((bar, offset) => bar.time !== bucketTime + offset * sourceBarSeconds)) continue;

    result.push({
      time: bucketTime,
      open: bucket[0].open,
      high: Math.max(...bucket.map((bar) => bar.high)),
      low: Math.min(...bucket.map((bar) => bar.low)),
      close: bucket[bucket.length - 1].close,
      volume: bucket.reduce((sum, bar) => sum + bar.volume, 0),
      closed: !partialLiveBucket && bucket.every((bar) => bar.closed !== false),
    });
  }
  return result;
}
