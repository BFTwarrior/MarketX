import type { Timeframe } from "./market";

export interface Point {
  /** UTC timestamp (seconds). */
  time: number;
  price: number;
  /** Optional normalized pointer pressure reserved for pressure-aware strokes. */
  pressure?: number;
}

/**
 * One visibility band for a bar-width unit, mirroring TradingView's
 * "Visible ranges" tab: a checkbox plus a from/to span.
 *
 * TradingView expresses visibility per unit ("minutes 1-59") rather than per
 * concrete interval. That only became expressible here once `Timeframe` stopped
 * being a fixed catalog — a 7-minute chart now has a value to test against the
 * minutes band.
 */
export interface DrawingIntervalRange {
  /** Bar-width unit the band applies to. Tick bars have no duration and are excluded. */
  unit: "s" | "m" | "H" | "D" | "W" | "M";
  /** Inclusive lower bound, in that unit. */
  from: number;
  /** Inclusive upper bound, in that unit. */
  to: number;
  /** Unchecked bands still render so the user can switch them back on. */
  enabled: boolean;
}

export interface DrawingIntervalVisibility {
  /**
   * Explicit supported intervals.
   *
   * Kept as the persisted shape for drawings saved before ranges existed, and
   * still written alongside `ranges` so older readers keep working.
   */
  timeframes: Timeframe[];
  /**
   * TradingView-style per-unit bands. When present this decides visibility and
   * `timeframes` is ignored, so a drawing can be visible on "7m" without the
   * catalog ever having listed it.
   */
  ranges?: DrawingIntervalRange[];
  /** Whether the drawing is shown on tick-based chart intervals. Defaults on for persisted drawings. */
  showOnTicks?: boolean;
  /** Whether the drawing is shown on Range chart style. Defaults on for persisted drawings. */
  showOnRange?: boolean;
}

/** Persisted group identity shared by every drawing in the same object-tree group. */
export interface DrawingGroup {
  id: string;
  name: string;
}

export type DrawingSyncMode = "chart-only" | "layout-symbol" | "global";

/** Scope binding used to project a flat persisted object into a layout/chart. */
export interface DrawingSyncBinding {
  mode: DrawingSyncMode;
  symbol: string;
  layoutId?: string;
  chartId?: string;
}

export interface DrawingDataBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/** Optional lower-timeframe bar retained inside a bounded drawing snapshot. */
export type DrawingDataSubBar = DrawingDataBar;

/**
 * Optional trade/quote update used for price-level volume reconstruction.
 * Missing volume represents one tick, matching tick-volume markets.
 */
export interface DrawingDataTick {
  time?: number;
  price: number;
  volume?: number;
  direction?: "up" | "down";
}

export interface DrawingDataSample extends DrawingDataBar {
  /** Lower-timeframe bars take precedence over the chart bar fallback. */
  subBars?: DrawingDataSubBar[];
  /** False when a persistence/capture bound removed part of this bar's detail. */
  subBarsComplete?: boolean;
  /** Price-level ticks take precedence over lower-timeframe bars when present. */
  ticks?: DrawingDataTick[];
  /**
   * True only when capture has explicit evidence that the retained tick ring
   * covers this snapshot's requested interval. Missing is intentionally not
   * treated as complete for legacy/recent partial rings.
   */
  ticksComplete?: boolean;
}

/** Immutable candle snapshot captured at a data-driven drawing transaction. */
export interface DrawingDataSnapshot {
  version: 1;
  symbol: string;
  capturedAt: number;
  /** Symbol tick size captured with the profile so render and hit geometry agree. */
  tickSize?: number;
  samples: DrawingDataSample[];
}

export interface DrawingRichContent {
  kind: "table" | "image" | "social";
  sourceUrl?: string;
  alt?: string;
  cells?: string[][];
}

export interface PositionDrawingExecution {
  accountId: string;
  clientCommandId: string;
  status: "submitting" | "pending" | "running" | "closed" | "rejected";
  brokerOrderId?: string;
  brokerPositionId?: string;
  updatedAt: number;
}
