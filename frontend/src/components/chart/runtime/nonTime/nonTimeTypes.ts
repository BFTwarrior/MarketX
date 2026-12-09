/**
 * Shared vocabulary for the non-time chart styles (Renko, Line Break, Kagi,
 * Point & Figure, Range).
 *
 * These styles abandon the time axis: one x slot is one finished element, and
 * the element is produced by a price rule, not by a bar period. That means the
 * converters are pure functions over the OHLC series — no React, no Lightweight
 * Charts, no store — so the Node suite can assert the price rules directly.
 *
 * Every element keeps a back-reference to the source candle that completed it.
 * The renderer needs it because the chart still has a real time axis for the
 * crosshair, the data window, alerts and the replay cursor; without the
 * back-reference a brick would have no timestamp at all.
 */

/** Trend of one element. Fixed brick/box/line counts reverse on this. */
export type NonTimeDirection = 1 | -1;

export interface NonTimeSourceRef {
  /** Index in the source candle array whose price completed the element. */
  sourceIndex: number;
  /** Open time (UTC seconds) of that source candle. */
  sourceTime: number;
}

/** Validation shared by every converter: a usable series and a positive step. */
export function isValidSeries(candles: readonly unknown[], step: number): boolean {
  return candles.length > 0 && Number.isFinite(step) && step > 0;
}
