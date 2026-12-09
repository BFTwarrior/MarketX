import type { Candle } from "@/types";
import { intrabarPoints } from "./intrabarPath";
import { isValidSeries, type NonTimeDirection, type NonTimeSourceRef } from "./nonTimeTypes";

/**
 * Renko conversion.
 *
 * Rule set, as documented by TradingView's Renko help page:
 *
 * 1. A new brick is created only when price moves a full `brickSize` away from
 *    the current brick's close. Moves smaller than one brick never paint.
 * 2. Bricks are same-sized boxes: open = previous brick close, close =
 *    open ± brickSize. Overlap is impossible by construction.
 * 3. A trend reversal needs `reversalBricks` worth of displacement measured
 *    from the anchor (the newest brick's close) — 2 by default, which is the
 *    classic "two brick reversal". A counter-move shorter than that paints
 *    nothing, however many same-direction bricks preceded it.
 * 4. Brick size source is either a fixed "Traditional" value, an ATR multiple,
 *    or a percentage of price.
 * 5. Every brick a move covers is painted. A tick or a close that jumps N
 *    bricks produces N bricks, so a reversal that clears `reversalBricks`
 *    paints `reversalBricks` bricks — more if the move overshoots — in the new
 *    direction. Bricks stay same-sized and contiguous, and the newest brick's
 *    close never lags the price that produced it.
 *
 * Two implementation notes that are assumptions, and are marked as such:
 *
 * - Bricks fill intrabar. The feed is OHLC-only, so the intrabar walk from
 *   `intrabarPath` reconstructs tick order (see that module's note). With real
 *   ticks the order differs whenever a candle crosses a level twice.
 * - High/low brick detection is exposed explicitly via `useHighLow`; off by
 *   default, only closes are walked, so the brick count matches TradingView's
 *   close-driven construction.
 */

export type RenkoBrickSizeType = "traditional" | "atr" | "percentage";

export interface RenkoBrick extends NonTimeSourceRef {
  /** Brick open price (= previous brick close). */
  open: number;
  /** Brick close price. */
  close: number;
  /**
   * Visible top of the brick, including its wick. A down brick's body top is
   * its open and its high wick rises above it; an up brick's body top is its
   * close and it carries no high wick.
   */
  high: number;
  /** Visible bottom of the brick, including its wick. Mirrors `high`. */
  low: number;
  /**
   * Swing high reached while this brick was forming, or `undefined` when the
   * brick carries no high wick.
   *
   * TradingView's wick help page states the asymmetry explicitly: "High wicks
   * will only appear on bricks that move down, and Low wicks will only appear
   * on bricks that move up." A wick marks a swing that moved more than one box
   * against the brick but less than two, so it never turns the chart.
   */
  wickHigh?: number;
  /**
   * Swing low reached while this brick was forming, or `undefined` when the
   * brick carries no low wick. Only up bricks can have one.
   */
  wickLow?: number;
  direction: NonTimeDirection;
  /** 1-based index of the brick in the finished series. */
  index: number;
}

export interface RenkoOptions {
  /**
   * Absolute brick size for `traditional` (user-defined, no default), ATR
   * look-back period for `atr` (default 14), or percent for `percentage`
   * (default 1). TradingView's help page gives 14 and 1% as the defaults of
   * those two methods and leaves the traditional value to the user.
   */
  brickSize?: number;
  brickSizeType?: RenkoBrickSizeType;
  /** Displacement, in bricks from the anchor, required to flip the trend. Default 2. */
  reversalBricks?: number;
  /**
   * Walk candle high/low instead of only closes. This mirrors TradingView's
   * `Source: close / OHLC` setting: OHLC can paint several bricks inside one
   * bar, while the close-driven source paints at most one brick per close.
   */
  useHighLow?: boolean;
}

const DEFAULT_REVERSAL_BRICKS = 2;

/** TradingView's documented ATR look-back default for the brick size. */
export const DEFAULT_RENKO_ATR_LENGTH = 14;

/** TradingView's documented Percentage (LTP) default for the brick size. */
export const DEFAULT_RENKO_PERCENTAGE = 1;

/**
 * Average true range over the last `length` candles. Used by the `atr` brick
 * size modes. Returns 0 for a series that is too short, which the caller must
 * treat as "no brick size available".
 */
export function averageTrueRange(candles: readonly Candle[], length = 14): number {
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

/** Resolve the concrete brick size for the requested mode. */
export function resolveRenkoBrickSize(
  candles: readonly Candle[],
  options: RenkoOptions,
): number {
  const type = options.brickSizeType ?? "traditional";
  const raw = options.brickSize;
  const finite = Number.isFinite(raw) && (raw as number) > 0;
  if (type === "atr") {
    const period = finite
      ? Math.max(1, Math.round(raw as number))
      : DEFAULT_RENKO_ATR_LENGTH;
    const atr = averageTrueRange(candles, period);
    return atr > 0 ? atr : 0;
  }
  if (type === "percentage") {
    const percent = finite ? (raw as number) : DEFAULT_RENKO_PERCENTAGE;
    const last = candles[candles.length - 1];
    if (!last || !Number.isFinite(last.close)) return 0;
    return (last.close * percent) / 100;
  }
  if (!finite) return 0;
  return raw as number;
}

/**
 * Build the Renko brick series from an OHLC series.
 *
 * The first brick is anchored at the first candle's open, which is what
 * TradingView does: the initial brick spans one brickSize from the series
 * start, and the standard one-brick-at-a-time construction takes over after it.
 */
export function renkoBricks(
  candles: readonly Candle[],
  options: RenkoOptions,
): RenkoBrick[] {
  const brickSize = resolveRenkoBrickSize(candles, options);
  if (!isValidSeries(candles, brickSize)) return [];
  const reversal = Math.max(1, Math.round(options.reversalBricks ?? DEFAULT_REVERSAL_BRICKS));
  const useHighLow = options.useHighLow === true;

  const bricks: RenkoBrick[] = [];
  /** Close of the newest brick — the level the next brick is measured from. */
  let anchor = candles[0].open;
  let direction: NonTimeDirection = 1;
  let started = false;
  /**
   * Extremes seen since the newest brick was pushed. A wick reports the swing
   * the bars after the previous brick produced, so the window is reset on every
   * push. With the close source these are extremes of closes; with the OHLC
   * source the walked path contributes the bar's high and low, which is exactly
   * what the help page says each source feeds the wick.
   */
  let windowHigh = candles[0].open;
  let windowLow = candles[0].open;

  const push = (
    close: number,
    ref: { sourceIndex: number; sourceTime: number },
  ): void => {
    const bodyOpen = anchor;
    const isDown = close < bodyOpen;
    const wickHigh = isDown && windowHigh > bodyOpen ? windowHigh : undefined;
    const wickLow = !isDown && windowLow < bodyOpen ? windowLow : undefined;
    bricks.push({
      open: bodyOpen,
      close,
      high: Math.max(bodyOpen, close, wickHigh ?? Number.NEGATIVE_INFINITY),
      low: Math.min(bodyOpen, close, wickLow ?? Number.POSITIVE_INFINITY),
      wickHigh,
      wickLow,
      direction: close > bodyOpen ? 1 : -1,
      index: bricks.length + 1,
      sourceIndex: ref.sourceIndex,
      sourceTime: ref.sourceTime,
    });
    direction = close > bodyOpen ? 1 : -1;
    anchor = close;
  };

  const observe = (price: number): void => {
    if (price > windowHigh) windowHigh = price;
    if (price < windowLow) windowLow = price;
  };

  /** Start a fresh wick window at the price that just formed a brick. */
  const resetWindow = (price: number): void => {
    windowHigh = price;
    windowLow = price;
  };

  /**
   * Paint one brick if `price` justifies it; returns whether one was painted.
   *
   * The reversal gate is measured from the newest brick's close: leaving an
   * up trend needs `reversalBricks` worth of downward displacement, and the
   * mirror for a down trend.
   */
  const step = (
    price: number,
    ref: { sourceIndex: number; sourceTime: number },
  ): boolean => {
    if (!started) {
      // No brick yet: the first full displacement from the anchor opens the
      // series, in whichever direction price reached first.
      if (price >= anchor + brickSize) {
        started = true;
        push(anchor + brickSize, ref);
        resetWindow(price);
        return true;
      }
      if (price <= anchor - brickSize) {
        started = true;
        push(anchor - brickSize, ref);
        resetWindow(price);
        return true;
      }
      return false;
    }
    if (price >= anchor + brickSize) {
      const required = anchor + brickSize * reversal;
      if (direction === -1 && price < required) return false;
      push(anchor + brickSize, ref);
      resetWindow(price);
      return true;
    }
    if (price <= anchor - brickSize) {
      const required = anchor - brickSize * reversal;
      if (direction === 1 && price > required) return false;
      push(anchor - brickSize, ref);
      resetWindow(price);
      return true;
    }
    return false;
  };

  /**
   * Walk one observation.
   *
   * `allowMultiple` is the Source switch. TradingView documents that a close
   * between the next two thresholds places one brick at the *first* threshold
   * and no more ("if the price closes between $56 and $58, this new brick will
   * be placed at $56"), so the close-driven source paints at most one brick per
   * close. The OHLC source walks the bar's own path, where price really does
   * visit every level, so it may paint several.
   */
  const consume = (
    price: number,
    ref: { sourceIndex: number; sourceTime: number },
    allowMultiple: boolean,
  ): void => {
    // The observation always widens the wick window before it can paint, so the
    // swing that formed a brick is part of that brick's own wick.
    observe(price);
    if (!allowMultiple) {
      step(price, ref);
      return;
    }
    // `guard` bounds the loop so a pathological brick size can never spin forever.
    let guard = 0;
    while (guard < 1_000_000) {
      guard += 1;
      if (!step(price, ref)) return;
    }
  };

  if (useHighLow) {
    // OHLC source: the walked path contributes each bar's high and low.
    for (const point of intrabarPoints(candles)) {
      consume(point.price, point, true);
    }
  } else {
    // Close source: wicks come from closes only, as the help page says.
    for (let index = 0; index < candles.length; index += 1) {
      const candle = candles[index];
      consume(candle.close, { sourceIndex: index, sourceTime: candle.time }, false);
    }
  }
  return bricks;
}

/** Convenience: bricks as OHLC boxes for a candlestick-shaped series. */
export function renkoBoxes(bricks: readonly RenkoBrick[]): {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}[] {
  return bricks.map((brick) => ({
    time: brick.sourceTime,
    open: brick.open,
    high: Math.max(brick.open, brick.close),
    low: Math.min(brick.open, brick.close),
    close: brick.close,
  }));
}
