import type { Candle } from '@/types';

/**
 * Constrains `v` to the inclusive range [`min`, `max`].
 *
 * When the bounds are inverted (`min > max`) the upper bound wins, so the
 * result is `max`. This direction is deliberate: callers pass a viewport or
 * container size as the upper bound, and a negative/extreme size should
 * collapse to zero rather than to the stale lower bound.
 *
 * Note: `chartTimeNavigation.ts` keeps its own variant on purpose because it
 * resolves inverted bounds the other way. Do not merge the two.
 */
export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Arithmetic mean. Returns 0 for an empty array rather than NaN. */
export function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/**
 * Sample standard deviation (Bessel-corrected, divides by `n - 1`).
 *
 * Returns 0 when there are fewer than two samples, because the sample
 * standard deviation is undefined there.
 */
export function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  const v = xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1);
  return Math.sqrt(v);
}

/**
 * True range of `c` against the previous candle.
 *
 * Without a previous candle this degenerates to the bar's own high-low span.
 */
export function trueRange(c: Candle, prev?: Candle): number {
  if (!prev) return c.high - c.low;
  return Math.max(
    c.high - c.low,
    Math.abs(c.high - prev.close),
    Math.abs(c.low - prev.close),
  );
}

/**
 * Wilder's ATR computed up to (and including) index `end`, looking back
 * `period` bars. Never touches data beyond `end` — safe for replay.
 *
 * Returns the arithmetic mean of true ranges over the lookback rather than the
 * recursive Wilder smoothing, matching how the chart overlays consume it.
 */
export function atrAt(candles: Candle[], end: number, period = 14): number {
  if (end < 1) return candles[end] ? candles[end].high - candles[end].low : 0;
  const start = Math.max(1, end - period + 1);
  let sum = 0;
  let n = 0;
  for (let i = start; i <= end; i++) {
    sum += trueRange(candles[i], candles[i - 1]);
    n++;
  }
  return n ? sum / n : 0;
}

/** Absolute open-to-close distance, ignoring direction. */
export function candleBody(c: Candle): number {
  return Math.abs(c.close - c.open);
}

/** Full high-low span of the bar. */
export function candleRange(c: Candle): number {
  return c.high - c.low;
}

/**
 * Bullish (or flat) bar test.
 *
 * A doji — where close equals open — counts as bullish so that a strict
 * `close > open` check upstream does not silently drop it from either bucket.
 */
export function isBull(c: Candle): boolean {
  return c.close >= c.open;
}

/**
 * Snaps `value` to the nearest multiple of `tick`.
 *
 * A non-positive `tick` means the instrument has no known tick size, so the
 * value is returned untouched instead of dividing by zero.
 */
export function roundTo(value: number, tick: number): number {
  if (tick <= 0) return value;
  return Math.round(value / tick) * tick;
}
