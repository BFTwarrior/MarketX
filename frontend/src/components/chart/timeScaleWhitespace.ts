import type { UTCTimestamp, WhitespaceData } from "lightweight-charts";
import type { Candle } from "@/types";

/**
 * Value-less time-scale slots kept past the newest candle.
 *
 * The count is deliberately a constant. It must never be derived from the
 * visible range: extending the timeline while handling a range notification
 * changes the logical range, which fires another notification, which extends the
 * timeline again — the feedback loop already documented in
 * `resolveCandleViewport`. A constant keeps the timeline length stable, so the
 * projection is idempotent.
 */
export const TIME_SCALE_WHITESPACE_BARS = 64;

/** A time-scale slot with no value, so no series draws it and no scale reads it. */
export type TimeScaleWhitespacePoint = WhitespaceData<UTCTimestamp>;

/** Only the timestamp matters here; the full candle shape is not required. */
type CandleTime = Pick<Candle, "time">;

/**
 * Candle spacing in seconds, taken from the newest usable delta.
 *
 * Mirrors `candleIntervalSeconds` in `services/candleViewport.ts`. Duplicated
 * rather than shared because that helper is private to the viewport module and
 * the two have different fallbacks: a viewport always needs a number, while the
 * whitespace projection must refuse to guess (see `timeScaleWhitespacePoints`).
 */
export function candleIntervalSeconds(candles: readonly CandleTime[]): number | null {
  for (let index = candles.length - 1; index > 0; index -= 1) {
    const delta = candles[index].time - candles[index - 1].time;
    if (Number.isFinite(delta) && delta > 0) return delta;
  }
  return null;
}

/**
 * The time axis, and with it the vertical grid lines, must keep running across
 * the right-offset whitespace — that is what TradingView does: measured on a 1w
 * chart, its blank area right of the last candle carries four vertical grid
 * lines, while the same area in MarketLens carried none and the axis stopped
 * labelling at the last tick.
 *
 * Lightweight Charts derives tick marks from the time scale's *points*, and the
 * right offset adds logical space without adding points, so the ticks stop at
 * the newest candle. Feeding the scale a few value-less ("whitespace") points
 * one interval apart restores them.
 *
 * Measured against Lightweight Charts 5.2.0 with 0, 8, 32 and 200 such points:
 * bar spacing, right-offset width (156px / 8 bars) and the right-scroll bound
 * (last candle + 8 bars) were identical, while the number of grid lines inside
 * the blank area went from 0 to 2. The extra points therefore change tick
 * coverage and nothing else — they are not gaps in the data and no series logic
 * reads them.
 */
export function timeScaleWhitespacePoints(
  candles: readonly CandleTime[],
  bars: number = TIME_SCALE_WHITESPACE_BARS,
): TimeScaleWhitespacePoint[] {
  if (bars <= 0 || candles.length === 0) return [];
  const interval = candleIntervalSeconds(candles);
  if (interval === null) return [];
  const lastTime = candles[candles.length - 1].time;
  const points: TimeScaleWhitespacePoint[] = [];
  for (let step = 1; step <= bars; step += 1) {
    points.push({ time: (lastTime + step * interval) as UTCTimestamp });
  }
  return points;
}
