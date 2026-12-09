import type { Candle } from "@/types";
import { kagiTurns, type KagiOptions } from "./nonTime/kagi";
import { pointAndFigureColumns, type PointAndFigureOptions } from "./nonTime/pointAndFigure";
import { rangeBars } from "./nonTime/range";
import { lineBreakLines } from "./nonTime/lineBreak";
import { renkoBricks, type RenkoOptions } from "./nonTime/renko";
import type { NonTimeSourceRef } from "./nonTime/nonTimeTypes";

export interface RangeSlot {
  time: number;
  sourceIndex: number;
  sourceTime: number;
}

export interface RangeCandlePoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface LineBreakStylePoint {
  time: number;
  sourceIndex: number;
  sourceTime: number;
  from: number;
  to: number;
  direction: 1 | -1;
}

export interface LineBreakStepPoint {
  time: number;
  value: number;
  color: string;
  sourceTime: number;
}

export interface RenkoStylePoint extends NonTimeSourceRef {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  direction: 1 | -1;
}

export interface KagiStylePoint extends NonTimeSourceRef {
  time: number;
  price: number;
  direction: 1 | -1;
  yang: boolean;
}

export interface PointAndFigureStyleColumn extends NonTimeSourceRef {
  time: number;
  index: number;
  mark: "X" | "O";
  direction: 1 | -1;
  lowBox: number;
  highBox: number;
  boxSize: number;
}

function projectLineBreakSlots(
  elements: readonly NonTimeSourceRef[],
  candles: readonly Candle[],
): RangeSlot[] {
  if (elements.length === 0 || candles.length === 0) return [];
  if (elements.some((element) => (
    !Number.isInteger(element.sourceIndex)
    || element.sourceIndex < 0
    || element.sourceIndex >= candles.length
    || !Number.isFinite(element.sourceTime)
    || candles[element.sourceIndex]?.time !== element.sourceTime
  ))) return [];

  const firstTime = candles[0].time;
  const lastTime = candles[candles.length - 1].time;
  if (!Number.isFinite(firstTime) || !Number.isFinite(lastTime) || lastTime < firstTime) return [];

  const span = Math.max(lastTime - firstTime, elements.length - 1);
  const startTime = lastTime - span;
  let previous = Number.NEGATIVE_INFINITY;

  return elements.map((element, index) => {
    const ideal = elements.length === 1
      ? lastTime
      : startTime + (span * index) / (elements.length - 1);
    let time = Math.round(ideal);
    if (time <= previous) time = previous + 1;
    previous = time;
    return { time, sourceIndex: element.sourceIndex, sourceTime: element.sourceTime };
  });
}

/**
 * Give each completed Range bar a unique time-axis slot while preserving its
 * source candle reference. A single candle may complete several range bars,
 * but Lightweight Charts rejects duplicate times in one series.
 */
export function projectRangeSlots(
  elements: readonly NonTimeSourceRef[],
  candles: readonly Candle[],
): RangeSlot[] {
  if (elements.length === 0 || candles.length === 0) return [];
  if (elements.some((element) => (
    !Number.isInteger(element.sourceIndex)
    || element.sourceIndex < 0
    || element.sourceIndex >= candles.length
    || !Number.isFinite(element.sourceTime)
    || candles[element.sourceIndex]?.time !== element.sourceTime
  ))) return [];

  const totals = new Map<number, number>();
  for (const element of elements) {
    totals.set(element.sourceIndex, (totals.get(element.sourceIndex) ?? 0) + 1);
  }

  const seen = new Map<number, number>();
  const slots: RangeSlot[] = [];
  let previous = Number.NEGATIVE_INFINITY;

  for (const element of elements) {
    const ordinal = (seen.get(element.sourceIndex) ?? 0) + 1;
    seen.set(element.sourceIndex, ordinal);
    const total = totals.get(element.sourceIndex) ?? 1;
    const base = element.sourceTime;
    const nextTime = candles[element.sourceIndex + 1]?.time;

    let ideal = base;
    if (total > 1) {
      ideal = typeof nextTime === "number" && nextTime > base
        ? base + ((nextTime - base) * ordinal) / (total + 1)
        : base + ordinal;
    }

    let time = Math.floor(ideal);
    if (time <= previous) time = Math.floor(previous) + 1;
    previous = time;
    slots.push({ time, sourceIndex: element.sourceIndex, sourceTime: element.sourceTime });
  }

  return slots;
}

/**
 * Project price-based elements onto unique ordered time-axis slots. More than
 * one Renko brick can be completed by one source candle; Lightweight Charts
 * requires strictly increasing times within a series, so keep each brick's
 * source reference while assigning it a distinct slot.
 */
export function buildRenkoStyleData(
  candles: readonly Candle[],
  options: RenkoOptions,
): RenkoStylePoint[] {
  if (candles.length < 2) return [];
  const bricks = renkoBricks(candles, options);
  if (bricks.length === 0) return [];
  const slots = projectRangeSlots(bricks, candles);
  if (slots.length !== bricks.length) return [];
  return bricks.map((brick, index) => ({
    time: slots[index].time,
    sourceIndex: brick.sourceIndex,
    sourceTime: brick.sourceTime,
    open: brick.open,
    high: brick.high,
    low: brick.low,
    close: brick.close,
    direction: brick.direction,
  }));
}

/** Give Kagi turns and the live endpoint distinct, source-mapped axis slots. */
export function buildKagiStyleData(
  candles: readonly Candle[],
  options: KagiOptions,
): KagiStylePoint[] {
  if (candles.length === 0) return [];
  const result = kagiTurns(candles, options);
  if (result.turns.length === 0) return [];
  const last = candles[candles.length - 1];
  const vertices = [
    ...result.turns.map((turn) => ({
      sourceIndex: turn.sourceIndex,
      sourceTime: turn.sourceTime,
      price: turn.price,
      direction: turn.direction,
      yang: turn.wasYang,
    })),
    {
      sourceIndex: candles.length - 1,
      sourceTime: last.time,
      price: result.currentExtreme,
      direction: result.currentDirection,
      yang: result.currentDirection === 1,
    },
  ];
  const slots = projectRangeSlots(vertices, candles);
  if (slots.length !== vertices.length) return [];
  return vertices.map((vertex, index) => ({ ...vertex, time: slots[index].time }));
}

/** Project one unique slot per Point & Figure column, retaining source candles. */
export function buildPointAndFigureStyleData(
  candles: readonly Candle[],
  options: PointAndFigureOptions,
): PointAndFigureStyleColumn[] {
  if (candles.length === 0) return [];
  const columns = pointAndFigureColumns(candles, options);
  if (columns.length === 0) return [];
  const slots = projectRangeSlots(columns, candles);
  if (slots.length !== columns.length) return [];
  return columns.map((column, index) => ({
    time: slots[index].time,
    sourceIndex: column.sourceIndex,
    sourceTime: column.sourceTime,
    index: column.index,
    mark: column.mark,
    direction: column.direction,
    lowBox: column.lowBox,
    highBox: column.highBox,
    boxSize: column.boxSize,
  }));
}

/** Build Range OHLC data with the requested symbol-specific price step. */
export function buildRangeStyleData(
  candles: readonly Candle[],
  rangeSize: number,
): RangeCandlePoint[] {
  if (candles.length < 2 || !Number.isFinite(rangeSize) || rangeSize <= 0) return [];
  if (candles.some((candle) => (
    !Number.isFinite(candle.time)
    || !Number.isFinite(candle.open)
    || !Number.isFinite(candle.high)
    || !Number.isFinite(candle.low)
    || !Number.isFinite(candle.close)
    || candle.high < candle.low
    || candle.open < candle.low
    || candle.open > candle.high
    || candle.close < candle.low
    || candle.close > candle.high
  ))) return [];
  const bars = rangeBars(candles, { rangeSize, rangeSizeType: "traditional" });
  const slots = projectRangeSlots(bars, candles);
  return bars.map((bar, index) => ({
    time: slots[index].time,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
  }));
}

/** Project confirmed Line Break events onto ordered, evenly spaced axis slots. */
export function buildLineBreakStyleData(
  candles: readonly Candle[],
): LineBreakStylePoint[] {
  if (candles.length < 2) return [];
  const lines = lineBreakLines(candles);
  if (lines.length === 0) return [];

  const slots = projectLineBreakSlots(lines, candles);
  if (slots.length !== lines.length) return [];

  return lines.map((line, index) => ({
    time: slots[index].time,
    sourceIndex: line.sourceIndex,
    sourceTime: line.sourceTime,
    from: line.from,
    to: line.to,
    direction: line.direction,
  }));
}

/** Build a colored stepped path, with each point retaining its source candle. */
export function buildLineBreakStepData(
  lines: readonly LineBreakStylePoint[],
  upColor: string,
  downColor: string,
): LineBreakStepPoint[] {
  if (lines.length === 0) return [];
  const first = lines[0];
  const slotWidth = lines.length > 1 ? lines[1].time - first.time : 1;
  return [
    {
      time: first.time - slotWidth,
      value: first.from,
      color: first.direction > 0 ? upColor : downColor,
      sourceTime: first.sourceTime,
    },
    ...lines.map((line) => ({
      time: line.time,
      value: line.to,
      color: line.direction > 0 ? upColor : downColor,
      sourceTime: line.sourceTime,
    })),
  ];
}
