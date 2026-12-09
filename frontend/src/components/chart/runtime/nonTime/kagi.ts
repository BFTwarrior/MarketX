import type { Candle } from "@/types";
import { isValidSeries, type NonTimeDirection, type NonTimeSourceRef } from "./nonTimeTypes";

/**
 * Kagi conversion.
 *
 * TradingView's Kagi rule set:
 *
 * 1. The chart is a single continuous line that changes thickness with the
 *    trend: yang (thick) while the trend is up, yin (thin) while it is down.
 * 2. The line only turns when price retraces by the line size. TradingView
 *    offers three methods for that size: traditional (a user-defined absolute
 *    value), ATR (an ATR look-back, default length 14) and percentage of the
 *    last traded price (default 1%). The size is resolved once from the series
 *    and then applied to every bar, which is what the help page describes.
 * 3. On a reversal the line's vertical shoulder sits at the level where the
 *    turn happened; the horizontal shift is one slot. That shoulder is what the
 *    renderer needs, which is why the output carries explicit `turns`.
 * 4. A Kagi line has no open/close body — there is only the polyline plus the
 *    yin/yang thickness switch.
 *
 * The converter walks closes: Kagi's reversal is a close-to-extreme distance,
 * and TradingView recomputes it from the close, not from intrabar wicks.
 */

export type KagiReversalType = "traditional" | "atr" | "percentage";

/** TradingView's documented look-back default for the ATR method. */
export const DEFAULT_KAGI_ATR_LENGTH = 14;

/** TradingView's documented default for the Percentage (LTP) method. */
export const DEFAULT_KAGI_PERCENTAGE = 1;

export interface KagiTurn extends NonTimeSourceRef {
  /** Price at which the line turned (the shoulder level). */
  price: number;
  /** Direction the line leaves this turn in. */
  direction: NonTimeDirection;
  /** 1-based index of the turn. */
  index: number;
  /** Whether the segment that ENDS at this turn was drawn thick (yang). */
  wasYang: boolean;
}

export interface KagiOptions {
  /**
   * Absolute reversal for `traditional` (user-defined, no default), or the
   * percentage for `percentage`. Unused by `atr`, whose size comes from the
   * series itself.
   */
  reversalAmount?: number;
  reversalType?: KagiReversalType;
  /** ATR look-back period for `atr`. TradingView default 14. */
  atrLength?: number;
}

export interface KagiResult {
  /** Turning points, oldest first. Always at least one for a non-empty series. */
  turns: KagiTurn[];
  /** Extreme reached in the current (unfinished) leg, for the live end of the line. */
  currentExtreme: number;
  /** Direction of the current leg. */
  currentDirection: NonTimeDirection;
}

/** Resolve the absolute reversal distance for the requested mode. */
export function resolveKagiReversal(
  price: number,
  options: KagiOptions,
): number {
  const type = options.reversalType ?? "traditional";
  const amount = options.reversalAmount;
  if (type === "percentage") {
    const percent = Number.isFinite(amount) && (amount as number) > 0
      ? (amount as number)
      : DEFAULT_KAGI_PERCENTAGE;
    return (price * percent) / 100;
  }
  if (!Number.isFinite(amount) || (amount as number) <= 0) return 0;
  return amount as number;
}

/**
 * Average true range over the last `length` candles.
 *
 * TradingView's ATR method "calculates what the ATR value would be in a regular
 * candlestick chart and then uses this value as the line size", so one value is
 * taken from the series rather than per-bar. Kept local so this module stays
 * independent of Renko's converter.
 */
export function kagiAverageTrueRange(
  candles: readonly Candle[],
  length: number,
): number {
  if (candles.length < 2 || length < 1) return 0;
  const from = Math.max(1, candles.length - length);
  let sum = 0;
  let count = 0;
  for (let index = from; index < candles.length; index += 1) {
    const candle = candles[index];
    const previous = candles[index - 1];
    sum += Math.max(
      candle.high - candle.low,
      Math.abs(candle.high - previous.close),
      Math.abs(candle.low - previous.close),
    );
    count += 1;
  }
  return count === 0 ? 0 : sum / count;
}

/**
 * One line size for the whole series, which is what TradingView applies.
 *
 * `average`, `traditional` and `percentage` all end up as a single absolute
 * distance: Traditional is the user's own value, Percentage is taken from the
 * most recent close and then "applied consistently across all bars", and ATR
 * reads one indicator value. Resolving it once also keeps a historical Kagi
 * line from shifting every time a new close arrives.
 */
export function resolveKagiLineSize(
  candles: readonly Candle[],
  options: KagiOptions,
): number {
  const type = options.reversalType ?? "traditional";
  if (type === "atr") {
    const raw = options.atrLength;
    const period = Number.isFinite(raw) && (raw as number) >= 1
      ? Math.max(1, Math.round(raw as number))
      : DEFAULT_KAGI_ATR_LENGTH;
    return kagiAverageTrueRange(candles, period);
  }
  const last = candles[candles.length - 1];
  if (!last || !Number.isFinite(last.close)) return 0;
  return resolveKagiReversal(last.close, options);
}

export function kagiTurns(
  candles: readonly Candle[],
  options: KagiOptions,
): KagiResult {
  const lineSize = resolveKagiLineSize(candles, options);
  if (!isValidSeries(candles, lineSize)) {
    return { turns: [], currentExtreme: 0, currentDirection: 1 };
  }

  const first = candles[0];
  const turns: KagiTurn[] = [
    {
      price: first.close,
      direction: 1,
      index: 1,
      wasYang: false,
      sourceIndex: 0,
      sourceTime: first.time,
    },
  ];

  let direction: NonTimeDirection = 1;
  let extreme = first.close;
  // The yang/yin state of the newest segment. TradingView starts a chart in the
  // yin (thin) state until the first reversal confirms a trend.
  let yang = false;

  for (let index = 1; index < candles.length; index += 1) {
    const candle = candles[index];
    const ref = { sourceIndex: index, sourceTime: candle.time };
    const close = candle.close;
    // One line size for the whole series, as TradingView applies it.
    const reversal = lineSize;
    if (!Number.isFinite(reversal) || reversal <= 0) continue;

    if (direction === 1) {
      if (close > extreme) {
        extreme = close;
        yang = true;
        continue;
      }
      if (extreme - close >= reversal) {
        // Turn down at the previous extreme.
        turns.push({
          price: extreme,
          direction: -1,
          index: turns.length + 1,
          wasYang: yang,
          ...ref,
        });
        direction = -1;
        extreme = close;
        yang = false;
      }
      continue;
    }

    if (close < extreme) {
      extreme = close;
      yang = false;
      continue;
    }
    if (close - extreme >= reversal) {
      turns.push({
        price: extreme,
        direction: 1,
        index: turns.length + 1,
        wasYang: yang,
        ...ref,
      });
      direction = 1;
      extreme = close;
      yang = true;
    }
  }

  return { turns, currentExtreme: extreme, currentDirection: direction };
}

/**
 * Flatten the turns into the polyline the renderer strokes.
 *
 * Each vertex is (slot, price). The slot advances only on a turn, which is the
 * defining property of a Kagi chart: the vertical move is unlimited, the
 * horizontal move is one slot per reversal.
 */
export function kagiPolyline(result: KagiResult): {
  x: number;
  price: number;
  yang: boolean;
  time: number;
}[] {
  const vertices = result.turns.map((turn, position) => ({
    x: position,
    price: turn.price,
    // A segment is yang when the leg leaving this turn goes up.
    yang: turn.direction === 1,
    time: turn.sourceTime,
  }));
  if (vertices.length === 0) return [];
  vertices.push({
    x: vertices.length,
    price: result.currentExtreme,
    yang: result.currentDirection === 1,
    time: vertices[vertices.length - 1].time,
  });
  return vertices;
}
