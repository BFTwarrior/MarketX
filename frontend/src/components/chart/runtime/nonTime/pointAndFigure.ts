import type { Candle } from "@/types";
import { isValidSeries, type NonTimeDirection, type NonTimeSourceRef } from "./nonTimeTypes";

/**
 * Point & Figure conversion.
 *
 * TradingView's P&F rule set:
 *
 * 1. Price is quantised into boxes of `boxSize`. A column of X's marks a rise,
 *    a column of O's marks a fall. One box = one row.
 * 2. A column continues while price keeps moving in its direction by another
 *    full box.
 * 3. A new column starts only when price reverses by `reversal` boxes. TradingView
 *    documents this as the "reversal amount", a user setting; the page gives no
 *    factory default, so `DEFAULT_REVERSAL` below is this module's fallback, not
 *    a TradingView default.
 * 4. Each finished candle contributes one price: its close. TradingView's P&F
 *    settings say "Source: Select which data point (e.g., close) will be used for
 *    chart calculations. The default is 'Close'", and only the projected
 *    (still-forming) bars are "based on current prices before the close".
 * 5. The x axis advances one slot per column, never per bar.
 *
 * `boxSizeType` mirrors TradingView: a fixed price box, an ATR-derived box
 * (`boxSize` = ATR period), or a percentage of price.
 *
 * Not modelled (documented gaps, see the task evidence file): the Source values
 * other than Close, TradingView's projected up/down bars for the unfinished bar,
 * the percentage mode's "rounded to the nearest minimum tick size" step (the
 * converter receives no tick size), and the exact ATR smoothing convention.
 */


export type PointAndFigureBoxSizeType = "traditional" | "atr" | "percentage";

export type PointAndFigureMark = "X" | "O";

export interface PointAndFigureColumn extends NonTimeSourceRef {
  /** 1-based index of the column. */
  index: number;
  /** `X` for a rising column, `O` for a falling one. */
  mark: PointAndFigureMark;
  direction: NonTimeDirection;
  /** Lowest box level occupied by this column. */
  lowBox: number;
  /** Highest box level occupied by this column. */
  highBox: number;
  /** Number of boxes in the column. */
  boxCount: number;
  /**
   * Resolved box size in price units, exactly what `resolvePointAndFigureBoxSize`
   * returned for this series. The renderer needs it to put each mark back on its
   * own row: `PointAndFigureOptions.boxSize` is a fixed price only in
   * `traditional` mode, and is an ATR period or a percentage in the other two,
   * so it is not a row height.
   */
  boxSize: number;
}

export interface PointAndFigureOptions {
  /** Fixed box size, ATR period, or percentage depending on `boxSizeType`. */
  boxSize: number;
  boxSizeType?: PointAndFigureBoxSizeType;
  /** Boxes required to start a new column. TradingView default 3. */
  reversal?: number;
}

/**
 * Fallback reversal amount used when the caller passes none. TradingView treats
 * the reversal amount as a user setting and its P&F help page states no factory
 * default (it only uses 3 in an example), so this value is this module's own
 * default, not a verified TradingView one.
 */
const DEFAULT_REVERSAL = 3;

/** Same true-range average as Renko's ATR mode; kept local so the two modules stay independent. */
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

export function resolvePointAndFigureBoxSize(
  candles: readonly Candle[],
  options: PointAndFigureOptions,
): number {
  const type = options.boxSizeType ?? "traditional";
  if (!Number.isFinite(options.boxSize) || options.boxSize <= 0) return 0;
  if (type === "atr") return averageTrueRange(candles, Math.max(1, Math.round(options.boxSize)));
  if (type === "percentage") {
    const last = candles[candles.length - 1];
    if (!last || !Number.isFinite(last.close)) return 0;
    return (last.close * options.boxSize) / 100;
  }
  return options.boxSize;
}

/**
 * Build P&F columns.
 *
 * Box levels are computed on absolute multiples of `boxSize` so two columns can
 * never disagree about where a box sits: level = floor(price / boxSize) * boxSize.
 */
export function pointAndFigureColumns(
  candles: readonly Candle[],
  options: PointAndFigureOptions,
): PointAndFigureColumn[] {
  const boxSize = resolvePointAndFigureBoxSize(candles, options);
  if (!isValidSeries(candles, boxSize)) return [];
  const reversal = Math.max(1, Math.round(options.reversal ?? DEFAULT_REVERSAL));

  const columns: PointAndFigureColumn[] = [];
  const boxOf = (price: number): number => Math.floor(price / boxSize);

  let mark: PointAndFigureMark = "X";
  let direction: NonTimeDirection = 1;
  let lowBox = 0;
  let highBox = 0;
  let started = false;
  let lastRef = { sourceIndex: 0, sourceTime: candles[0].time };

  const flush = (): void => {
    if (!started) return;
    columns.push({
      index: columns.length + 1,
      mark,
      direction,
      lowBox: lowBox * boxSize,
      highBox: highBox * boxSize,
      boxCount: highBox - lowBox + 1,
      boxSize,
      ...lastRef,
    });
  };

  for (let index = 0; index < candles.length; index += 1) {
    const candle = candles[index];
    if (!Number.isFinite(candle.close)) continue;
    const level = boxOf(candle.close);
    lastRef = { sourceIndex: index, sourceTime: candle.time };

    if (!started) {
      started = true;
      lowBox = level;
      highBox = level;
      continue;
    }

    if (mark === "X") {
      if (level > highBox) {
        highBox = level;
        continue;
      }
      if (highBox - level >= reversal) {
        // Close the X column, open an O column one box below its bottom.
        flush();
        mark = "O";
        direction = -1;
        highBox = highBox - 1;
        lowBox = level;
      }
      continue;
    }

    if (level < lowBox) {
      lowBox = level;
      continue;
    }
    if (level - lowBox >= reversal) {
      flush();
      mark = "X";
      direction = 1;
      lowBox = lowBox + 1;
      highBox = level;
    }
  }
  flush();
  return columns;
}

/**
 * Expand columns into individual boxes for the renderer: one entry per mark,
 * positioned by column slot and box row.
 *
 * `row` is an absolute box number (`floor(price / boxSize)`), so two columns
 * can never disagree about where a row sits, and `price` is that row's level.
 *
 * The row height is read from `column.boxSize` — the value
 * `resolvePointAndFigureBoxSize` actually used to build the column — never from
 * `options.boxSize`. In `atr` mode the option is an ATR *period* and in
 * `percentage` mode it is a *percent*, so treating it as a row height divided
 * every box level by the wrong number and shifted each mark onto a grid that
 * did not match the column that produced it.
 */
export function pointAndFigureBoxes(
  columns: readonly PointAndFigureColumn[],
): {
  x: number;
  row: number;
  price: number;
  mark: PointAndFigureMark;
  time: number;
}[] {
  const boxes: {
    x: number;
    row: number;
    price: number;
    mark: PointAndFigureMark;
    time: number;
  }[] = [];
  columns.forEach((column, slot) => {
    const boxSize = column.boxSize;
    if (!Number.isFinite(boxSize) || boxSize <= 0) return;
    const fromRow = Math.round(column.lowBox / boxSize);
    const toRow = Math.round(column.highBox / boxSize);
    for (let row = fromRow; row <= toRow; row += 1) {
      boxes.push({
        x: slot,
        row,
        price: row * boxSize,
        mark: column.mark,
        time: column.sourceTime,
      });
    }
  });
  return boxes;
}
