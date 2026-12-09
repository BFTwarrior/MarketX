import type { Candle } from "@/types";
import { isValidSeries, type NonTimeDirection, type NonTimeSourceRef } from "./nonTimeTypes";

/**
 * Line Break conversion.
 *
 * TradingView's rule set for the "three line break" / "line count" style:
 *
 * TradingView documents close-based breaks of the previous lines and a typical
 * lookback of three. The projection layer renders confirmed line events as a
 * stepped path; this module only determines the event prices and directions.
 *
 * 1. A new line in the current direction is recorded whenever the close extends
 *    beyond the extreme of the previous `lineCount` lines in that direction.
 *    Upside lines compare against the highest high of the last N lines,
 *    downside lines against the lowest low.
 * 2. The direction only flips when the close breaks the extreme of the last
 *    `lineCount` lines against the trend. With the default `lineCount = 3`
 *    that is a "three line break".
 * 3. The initial close acts as the first break reference in this implementation;
 *    the official help page does not specify the initialization edge case.
 *
 * This converter evaluates closes, matching the close-driven break rule in the
 * TradingView help page. It does not define line width, color, or projection.
 */

export interface LineBreakLine extends NonTimeSourceRef {
  /** Direction the line was drawn in. */
  direction: NonTimeDirection;
  /** Price at the start of the line. */
  from: number;
  /** Price at the end of the line. */
  to: number;
  /** Top of the line's price band. */
  high: number;
  /** Bottom of the line's price band. */
  low: number;
  /** 1-based index of the line in the finished series. */
  index: number;
}

export interface LineBreakOptions {
  /**
   * Number of lines the close must break to draw a new line / flip direction.
   * TradingView documents 3 as the typical setting; the chart setting lets the
   * user define this value.
   */
  lineCount?: number;
}

const DEFAULT_LINE_COUNT = 3;

export function lineBreakLines(
  candles: readonly Candle[],
  options: LineBreakOptions = {},
): LineBreakLine[] {
  const lineCount = Math.max(2, Math.round(options.lineCount ?? DEFAULT_LINE_COUNT));
  if (!isValidSeries(candles, lineCount)) return [];

  const lines: LineBreakLine[] = [];
  const push = (
    direction: NonTimeDirection,
    from: number,
    to: number,
    ref: { sourceIndex: number; sourceTime: number },
  ): void => {
    lines.push({
      direction,
      from,
      to,
      high: Math.max(from, to),
      low: Math.min(from, to),
      index: lines.length + 1,
      sourceIndex: ref.sourceIndex,
      sourceTime: ref.sourceTime,
    });
  };

  // Line Break has no degenerate opening element: the first candle's close is
  // the virtual break level the first real line has to clear, and the first
  // line starts from that level. TradingView does the same — its chart opens
  // with an empty slot, not a zero-height line.
  let direction: NonTimeDirection = 1;
  const anchor = candles[0].close;

  for (let index = 1; index < candles.length; index += 1) {
    const candle = candles[index];
    const ref = { sourceIndex: index, sourceTime: candle.time };
    const close = candle.close;

    // The break levels are the extremes of the last `lineCount` lines, or the
    // opening anchor while fewer than one line exists.
    const recent = lines.slice(-lineCount);
    const highestHigh = recent.length === 0
      ? anchor
      : recent.reduce((max, line) => Math.max(max, line.high), -Infinity);
    const lowestLow = recent.length === 0
      ? anchor
      : recent.reduce((min, line) => Math.min(min, line.low), Infinity);
    const from = lines.length === 0 ? anchor : lines[lines.length - 1].to;

    if (direction === 1) {
      if (close > highestHigh) {
        // Continue up: the new line starts where the previous one ended, so
        // the staircase has no gap.
        push(1, from, close, ref);
        continue;
      }
      if (close < lowestLow) {
        direction = -1;
        push(-1, from, close, ref);
      }
      continue;
    }

    if (close < lowestLow) {
      push(-1, from, close, ref);
      continue;
    }
    if (close > highestHigh) {
      direction = 1;
      push(1, from, close, ref);
    }
  }

  return lines;
}

/**
 * Lines as drawable segments. `x` is the element slot (one per line), which is
 * what makes this a non-time series: the renderer maps slot -> pixel, not time.
 */
export function lineBreakSegments(lines: readonly LineBreakLine[]): {
  x: number;
  from: number;
  to: number;
  direction: NonTimeDirection;
  time: number;
}[] {
  return lines.map((line, position) => ({
    x: position,
    from: line.from,
    to: line.to,
    direction: line.direction,
    time: line.sourceTime,
  }));
}
