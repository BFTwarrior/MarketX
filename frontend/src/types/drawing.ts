/** User drawing primitives rendered on the chart overlay canvas. */
import type { DrawingTool } from "./drawingToolManifest";
import type {
  DrawingDataSnapshot, DrawingGroup, DrawingIntervalVisibility,
  DrawingRichContent, DrawingSyncBinding, Point, PositionDrawingExecution,
} from "./drawingPayload";
export type * from "./drawingPayload";
export * from "./drawingLevels";
import type { GannConfig } from "./gann";
import type { RegressionTrendProperties, RegressionTrendSource } from "./regressionTrend";
import type { VolumeProfileProperties } from "./volumeProfile";
export type { DrawingTool } from "./drawingToolManifest";
export { ALL_DRAWING_TOOL_IDS } from "./drawingToolManifest";
export * from "./regressionTrend";
export * from "./volumeProfile";

export type LineStyle = "solid" | "dashed" | "dotted";
export type LineEnd = "normal" | "arrow";
export const LINE_WIDTH_OPTIONS = [1, 2, 3, 4] as const;

export type LineStat =
  | "priceRange"
  | "percentChange"
  | "pips"
  | "barsRange"
  | "dateTimeRange"
  | "volume"
  | "distance"
  | "angle";
export type LineStatsPosition = "left" | "center" | "right" | "auto";

export const LINE_STATS: readonly { id: LineStat; label: string }[] = [
  { id: "priceRange", label: "Price range" },
  { id: "percentChange", label: "Percent change" },
  { id: "pips", label: "Change in pips" },
  { id: "barsRange", label: "Bars range" },
  { id: "dateTimeRange", label: "Date/time range" },
  { id: "volume", label: "Volume" },
  { id: "distance", label: "Distance" },
  { id: "angle", label: "Angle" },
] as const;

export interface ChannelLevelConfig {
  value: number;
  enabled: boolean;
  color?: string;
}

/**
 * Optional metrics the Long/Short position tool can append to its on-chart
 * labels (TradingView's "Stats" multi-select). Absolute TP/SL price levels are
 * drawn separately as right-edge price badges; `percent` = price offset %,
 * `ticks` = offset in ticks, `rr` = risk/reward, `amount` = money P/L (needs
 * account + risk configured).
 */
export type PositionStat = "percent" | "ticks" | "rr" | "amount";

export const DEFAULT_POSITION_STATS: PositionStat[] = [
  "percent",
  "ticks",
  "amount",
  "rr",
];

/** All position stats in display order, with human labels for the dropdown. */
export const POSITION_STATS: { id: PositionStat; label: string }[] = [
  { id: "percent", label: "TP/SL price offset, %" },
  { id: "ticks", label: "TP/SL price offset, ticks" },
  { id: "rr", label: "Risk/Reward ratio" },
  { id: "amount", label: "Risk/Reward amount" },
];

export type FibTextMode = "values" | "percent";
export type FibAlignH = "left" | "center" | "right";
export type FibAlignV = "top" | "middle" | "bottom";

export interface FibLevelConfig {
  value: number;
  enabled: boolean;
  color: string;
  text?: string;
}

export interface BaseDrawing
  extends RegressionTrendProperties, VolumeProfileProperties {
  /** Persisted frontend payload schema. Unversioned historical payloads decode as v1. */
  schemaVersion?: number;
  id: string;
  /** Last local edit time in Unix milliseconds, absent for historical drawings. */
  updatedAt?: number;
  tool: DrawingTool;
  /** Optional user-facing label shown in settings and the Object Tree. */
  name?: string;
  /** Group metadata is repeated on members so it survives the flat drawing API. */
  group?: DrawingGroup;
  /** Historical drawings without this field decode as globally synchronized. */
  sync?: DrawingSyncBinding;
  color: string;
  /** Optional independent median line color for pitchfork variants. */
  medianColor?: string;
  lineWidth: number;
  points: Point[];
  /** Bounded immutable source data for Wave D calculations. */
  dataSnapshot?: DrawingDataSnapshot;
  /** TradingView Bars Pattern display options. */
  /** TradingView mode IDs: HL Bars, Line-Close, OC Bars, Line-Open/High/Low/HL2. */
  barsPatternMode?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  barsPatternMirrored?: boolean;
  barsPatternFlipped?: boolean;
  /** TradingView Ghost Feed inputs; average candle range and spacing in minimum ticks. */
  ghostFeedAverageHL?: number;
  ghostFeedVariance?: number;
  ghostFeedUpColor?: string;
  ghostFeedDownColor?: string;
  ghostFeedBorderUpColor?: string;
  ghostFeedBorderDownColor?: string;
  ghostFeedWickColor?: string;
  ghostFeedDrawBorder?: boolean;
  ghostFeedDrawWick?: boolean;
  ghostFeedTransparency?: number;
  /** TradingView Position Forecast source, target, and result label styling. */
  forecastSourceTextColor?: string;
  forecastSourceBackgroundColor?: string;
  forecastSourceBorderColor?: string;
  forecastTargetTextColor?: string;
  forecastTargetBackgroundColor?: string;
  forecastTargetBorderColor?: string;
  forecastSuccessTextColor?: string;
  forecastFailureTextColor?: string;
  forecastSuccessBackgroundColor?: string;
  forecastFailureBackgroundColor?: string;
  forecastTransparency?: number;
  /** Anchored VWAP drawing standard-deviation band settings. */
  anchoredVwapSource?: RegressionTrendSource;
  anchoredVwapCalculateBands?: boolean;
  anchoredVwapBandMultiplier?: number;
  /** Sanitized, script-free rich content model. */
  content?: DrawingRichContent;
  text?: string;
  /** Font size (px) for text / emoji annotations. Defaults to 13. */
  fontSize?: number;
  /** Line style: solid (default), dashed, or dotted. */
  lineStyle?: LineStyle;
  /** Optional endpoint decorations for finite two-point line tools. */
  lineStart?: LineEnd;
  lineEnd?: LineEnd;
  /** Trendline parity controls. */
  showMidpoint?: boolean;
  /** Visual endpoint and midpoint anchor radii in CSS pixels. */
  endpointRadius?: number;
  midpointRadius?: number;
  showPriceLabels?: boolean;
  /** Axis-time label for vertical/cross-line tools. Historical payloads default to visible. */
  showTimeLabel?: boolean;
  /** TradingView's independent Trendline/Ray/Extended Line stat controls. */
  lineStats?: LineStat[];
  lineStatsPosition?: LineStatsPosition;
  alwaysShowLineStats?: boolean;
  /** @deprecated Legacy combined price/percent chip; decoded as two lineStats. */
  showStats?: boolean;
  /** Measurement range statistics label appearance. */
  statsLabelTextColor?: string;
  statsLabelOpacity?: number;
  statsLabelFontSize?: number;
  statsLabelBackground?: boolean;
  statsLabelBackgroundColor?: string;
  statsLabelBackgroundOpacity?: number;
  /** Fill color for shapes (rectangle, circle, etc.). */
  fillColor?: string;
  /** Fill opacity (0–1). */
  opacity?: number;
  /** Stacking order; higher renders on top. */
  zIndex?: number;
  /** Objects above the instrument in the object tree paint over its candles. */
  aboveSeries?: boolean;
  locked?: boolean;
  visible?: boolean;
  /** Per-interval visibility. Undefined preserves historical all-interval behavior. */
  intervalVisibility?: DrawingIntervalVisibility;
  /** Monotonic local mutation counter and last acknowledged server revision. */
  clientRevision?: number;
  serverRevision?: number;
  /** Position tools (long/short): stop-loss & take-profit price levels. */
  stop?: number;
  target?: number;
  /** Long/Short position tool settings (TradingView-style). */
  accountSize?: number;
  accountCurrency?: string;
  lotSize?: number;
  /** Risk value — interpreted as % of account or absolute amount per `riskUnit`. */
  riskValue?: number;
  /** True until the user explicitly changes the position tool's risk input. */
  riskValueDefaulted?: boolean;
  riskUnit?: "%" | "amount";
  leverage?: number;
  /** Decimal places for the computed position quantity. */
  qtyPrecision?: number;
  /** Whether the on-chart info labels are shown (default true). */
  showLabels?: boolean;
  /** Position tool — stop/loss zone & line colour (default TradingView red). */
  stopColor?: string;
  /** Position tool — target/profit zone & line colour (default TV green). */
  targetColor?: string;
  /** Position tool — which extra stats appear on the labels. */
  positionStats?: PositionStat[];
  /** Position tool — render the stat chips in a tighter, abbreviated form. */
  compactStats?: boolean;
  /** Position tool — keep stats visible even when the tool isn't selected. */
  alwaysShowStats?: boolean;
  /** Fibonacci object settings (TradingView-style). */
  fibTrendLine?: boolean;
  fibTrendLineColor?: string;
  fibTrendLineWidth?: number;
  fibTrendLineStyle?: LineStyle;
  fibLevelsLine?: boolean;
  fibLevelLineColor?: string;
  fibLevelLineWidth?: number;
  fibLevelLineStyle?: LineStyle;
  fibLevels?: FibLevelConfig[];
  fibUseOneColor?: boolean;
  fibBackground?: boolean;
  fibReverse?: boolean;
  fibShowPrices?: boolean;
  fibShowLevels?: boolean;
  fibLevelsFormat?: FibTextMode;
  fibLabelsHAlign?: FibAlignH;
  fibLabelsVAlign?: FibAlignV;
  fibShowText?: boolean;
  fibTextHAlign?: FibAlignH;
  fibTextVAlign?: FibAlignV;
  fibLogScale?: boolean;
  fibFullCircles?: boolean;
  fibGrid?: boolean;
  /** Typed TradingView Gann Fan/Square/Box configuration. */
  gann?: GannConfig;
  /** Parallel-channel ratios, where 0 is the baseline and 1 the offset side. */
  channelLevels?: ChannelLevelConfig[];
  channelBackground?: boolean;
  // --- TradingView object-settings parity (shapes & text) ---
  /** Bold / italic for text (text tool + text inside a shape). */
  bold?: boolean;
  italic?: boolean;
  /** Horizontal alignment of a shape's inner text. */
  textHAlign?: "left" | "center" | "right";
  /** Vertical alignment of a shape's inner text. */
  textVAlign?: "top" | "middle" | "bottom";
  /** Color of a shape's inner text (falls back to `color`). */
  textColor?: string;
  /** Standalone Text tool background box controls. */
  textBackground?: boolean;
  textBackgroundColor?: string;
  /** Standalone Text tool border box controls. */
  textBorder?: boolean;
  textBorderColor?: string;
  /** Wrap standalone Text tool content inside the visual text box. */
  textWrap?: boolean;
  /** Shape extension across the chart (rectangle): none/left/right/both. */
  extend?: "none" | "left" | "right" | "both";
  /** Draw a horizontal middle line through a rectangle. */
  showMiddleLine?: boolean;
  middleLineColor?: string;
  middleLineStyle?: LineStyle;
  /** Position tool trade lifecycle status. */
  tradeStatus?: "pending" | "running" | "tp_hit" | "sl_hit";
  /**
   * Durable link to the broker command/resource created from this Long/Short
   * drawing. The normal drawing sync persists it in the backend payload.
   */
  execution?: PositionDrawingExecution;
  /** UNIX time (seconds) of the candle that first hit TP or SL. */
  hitTime?: number;
  /** Price level at which the hit occurred (target or stop price). */
  hitPrice?: number;
  /**
   * Transient render-only flag: true on the cloned drawing the renderer builds
   * from live drag points. Tools use it to suppress mid-drag side effects (e.g.
   * the position tool's TP/SL hit-freeze that would otherwise snap-extend the
   * box width while the user is still dragging). Never persisted to the store.
   */
  _dragging?: boolean;
  /**
   * Transient render-only flag used by the shared DOM text editor. The canvas
   * keeps drawing the object's geometry and selection handles while suppressing
   * its text, so a transparent inline editor never produces doubled glyphs.
   */
  _textEditing?: boolean;
}

export type Drawing = BaseDrawing;

/**
 * Style families used for the floating toolbar settings/templates. A template
 * saved from a shape can only be applied to another shape, etc. (TradingView
 * scopes its style templates the same way).
 */
export type StyleFamily = "line" | "shape" | "text";

/**
 * A reusable style preset ("template") the user can save from one object and
 * apply to another of the same family. Style-only — never points / id — so a
 * bad template can't move or duplicate objects.
 */
export interface DrawingTemplate
  extends RegressionTrendProperties, VolumeProfileProperties {
  /** Backend id when the template is synced; absent for anonymous/local presets. */
  id?: string;
  name: string;
  family: StyleFamily;
  color: string;
  lineWidth?: number;
  lineStyle?: LineStyle;
  lineStart?: LineEnd;
  lineEnd?: LineEnd;
  showMidpoint?: boolean;
  endpointRadius?: number;
  midpointRadius?: number;
  showPriceLabels?: boolean;
  lineStats?: LineStat[];
  lineStatsPosition?: LineStatsPosition;
  alwaysShowLineStats?: boolean;
  showStats?: boolean;
  fillColor?: string;
  opacity?: number;
  fontSize?: number;
  showLabels?: boolean;
  bold?: boolean;
  italic?: boolean;
  textColor?: string;
  textBackground?: boolean;
  textBackgroundColor?: string;
  textBorder?: boolean;
  textBorderColor?: string;
  textWrap?: boolean;
  textHAlign?: "left" | "center" | "right";
  textVAlign?: "top" | "middle" | "bottom";
  extend?: "none" | "left" | "right" | "both";
  showMiddleLine?: boolean;
  middleLineColor?: string;
  middleLineStyle?: LineStyle;
  fibTrendLine?: boolean;
  fibTrendLineColor?: string;
  fibTrendLineWidth?: number;
  fibTrendLineStyle?: LineStyle;
  fibLevelsLine?: boolean;
  fibLevelLineColor?: string;
  fibLevelLineWidth?: number;
  fibLevelLineStyle?: LineStyle;
  fibLevels?: FibLevelConfig[];
  fibUseOneColor?: boolean;
  fibBackground?: boolean;
  fibReverse?: boolean;
  fibShowPrices?: boolean;
  fibShowLevels?: boolean;
  fibLevelsFormat?: FibTextMode;
  fibLabelsHAlign?: FibAlignH;
  fibLabelsVAlign?: FibAlignV;
  fibShowText?: boolean;
  fibTextHAlign?: FibAlignH;
  fibTextVAlign?: FibAlignV;
  fibLogScale?: boolean;
  fibFullCircles?: boolean;
  fibGrid?: boolean;
  gann?: GannConfig;
  channelLevels?: ChannelLevelConfig[];
  channelBackground?: boolean;
}

// Compatibility exports. The manifest is now the only metadata source.
export {
  DRAWING_TOOLS,
  MODE_TOOLS,
  SHAPE_TOOLS,
  styleFamily,
} from "./drawingToolManifest";
