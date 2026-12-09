/**
 * Non-time chart styles.
 *
 * These five TradingView styles abandon the time axis (one x slot per finished
 * element instead of per period), so each one is a pure OHLC -> element
 * converter plus a small projection helper the renderer can stroke. Nothing
 * here imports React, Lightweight Charts or the store: the Node suite asserts
 * the price rules directly, and the integration layer (`useChartChartStyle`)
 * decides how to paint the result.
 *
 * Wiring is intentionally NOT done here — the integration entry points
 * (`chartStyleCatalog.ts`, `useChartChartStyle.ts`) stay single-writer while the
 * two halves of this workstream land in parallel.
 */
export {
  intrabarPath,
  intrabarPoints,
  type IntrabarPoint,
} from "./intrabarPath";
export {
  isValidSeries,
  type NonTimeDirection,
  type NonTimeSourceRef,
} from "./nonTimeTypes";
export {
  averageTrueRange,
  renkoBoxes,
  renkoBricks,
  resolveRenkoBrickSize,
  type RenkoBrick,
  type RenkoBrickSizeType,
  type RenkoOptions,
} from "./renko";
export {
  lineBreakLines,
  lineBreakSegments,
  type LineBreakLine,
  type LineBreakOptions,
} from "./lineBreak";
export {
  kagiPolyline,
  kagiTurns,
  resolveKagiReversal,
  type KagiOptions,
  type KagiResult,
  type KagiReversalType,
  type KagiTurn,
} from "./kagi";
export {
  pointAndFigureBoxes,
  pointAndFigureColumns,
  resolvePointAndFigureBoxSize,
  type PointAndFigureBoxSizeType,
  type PointAndFigureColumn,
  type PointAndFigureMark,
  type PointAndFigureOptions,
} from "./pointAndFigure";
export {
  rangeBars,
  rangeBoxes,
  resolveRangeSize,
  type RangeBar,
  type RangeBarSizeType,
  type RangeOptions,
} from "./range";
