import type { Candle } from "@/types";

/**
 * Data-change signature for the chart-style overlay series.
 *
 * Covers every field that can change how an overlay paints — time, open, high,
 * low, close across the WHOLE array — because column colours depend on the
 * open/close relation and OHLC overlays repaint from raw values. A lighter
 * signature (length + last close) missed intraday corrections and middle-bar
 * fixes, leaving stale pixels on screen.
 *
 * Precision: values hash through their exact shortest round-trip text form
 * (Number#toString on a float64 reproduces the value exactly), so a quote
 * change below one tick — 1.23451 → 1.23452 — flips the signature. FNV-1a is
 * O(n) but cheap: the overlay write path is O(n) anyway (setData), so the
 * signature never dominates.
 */
export function chartStyleDataSignature(candles: readonly Candle[]): string {
  let hash = 0x811c9dc5;
  const push = (value: number) => {
    // Full-precision shortest representation: never round, or valid quote
    // changes below the rounding step would be dropped from the signature.
    const text = Number.isFinite(value) ? String(value) : "nan";
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
  };
  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    push(c.time);
    push(c.open);
    push(c.high);
    push(c.low);
    push(c.close);
  }
  return `${hash.toString(16)}:${candles.length}`;
}
