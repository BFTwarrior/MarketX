import type { StyleFamily } from "./drawing";
import {
  cloneGannConfig,
  DEFAULT_GANN_BOX_CONFIG,
  DEFAULT_GANN_FAN_CONFIG,
  DEFAULT_GANN_SQUARE_CONFIG,
  type GannFamily,
} from "./gann";
import { DEFAULT_REGRESSION_TREND_CONFIG } from "./regressionTrend";
import { DEFAULT_VOLUME_PROFILE_CONFIG } from "./volumeProfile";

/** Stable ids and their metadata intentionally live in the same module. */
export const ALL_DRAWING_TOOL_IDS = [
  "cursor", "crosshair", "dotCursor", "demonstrationCursor", "magicCursor",
  "eraser", "measure", "zoomIn",
  "trendline", "ray", "extendedLine", "trendAngle", "horizontal",
  "horizRay", "vertical", "crossLine", "infoLine", "channel",
  "rectangle", "rotatedRect", "circle", "ellipse", "triangle",
  "polyline", "curve", "doubleCurve", "arc", "path", "fib",
  "fibRetracement", "fibExtension", "text", "emoji", "long", "short",
  "brush", "highlighter", "arrowMarker", "arrow", "arrowMarkUp",
  "arrowMarkDown", "arrowMarkLeft", "arrowMarkRight",
  "priceRange", "dateRange", "datePriceRange",
  "flatTopBottom", "disjointChannel",
  "note", "anchoredNote", "priceNote", "pin", "callout", "comment", "priceLabel", "signpost", "flag",
  "cyclicLines", "fibTimeZone",
  "fibChannel", "fibSpeedFan", "fibSpeedArcs", "fibCircles", "fibSpiral", "fibWedge",
  "trendFibTime", "pitchfan", "gannFan", "gannSquare", "gannBox",
  "pitchfork", "insidePitchfork", "schiffPitchfork", "modifiedSchiffPitchfork",
  "gannSquareFixed", "abcdPattern", "xabcdPattern", "cypherPattern", "trianglePattern", "threeDrivesPattern",
  "headShouldersPattern", "elliottImpulse", "elliottTriangle",
  "elliottTripleCombo", "elliottCorrection", "elliottDoubleCombo", "timeCycles",
  "anchoredVWAP", "fixedVolumeProfile", "anchoredVolumeProfile", "regressionTrend", "sineLine",
  "barsPattern", "ghostFeed", "forecast", "sector", "table", "image", "socialEmbed",
] as const;

export type DrawingTool = (typeof ALL_DRAWING_TOOL_IDS)[number];

export type DrawingCreationMode =
  | "mode"
  | "one-point"
  | "two-point"
  | "fixed-multi-point"
  | "click-freeform"
  | "pointer-continuous";

/** Declarative editing-handle topology shared by rendering, hit testing, and transforms. */
export type DrawingHandleProfile =
  | "none"
  | "raw-points"
  | "endpoints"
  | "position-6"
  | "rect-8"
  | "ellipse-axes-4"
  | "table-grid"
  | "corner-box-4";

export type DrawingIconKey =
  | "cursor" | "target" | "eraser" | "ruler" | "trend" | "ray"
  | "branch" | "triangle" | "horizontal" | "vertical" | "crosshair"
  | "square" | "circle" | "pen" | "spline" | "path" | "doubleCurve"
  | "fib" | "fibExtension" | "long" | "short" | "brush"
  | "highlighter" | "arrowUpRight" | "arrowUp" | "arrowDown"
  | "arrowLeft" | "arrowRight" | "text" | "emoji" | "dot"
  | "presentation" | "magic" | "pin" | "spiral"
  | "tvTrendline" | "tvRay" | "tvInfoLine" | "tvExtendedLine"
  | "tvTrendAngle" | "tvHorizontal" | "tvHorizontalRay" | "tvVertical"
  | "tvCrossline" | "tvParallelChannel" | "tvRegressionTrend"
  | "tvFlatTopBottom" | "tvDisjointChannel" | "tvPitchfork"
  | "tvSchiffPitchfork" | "tvModifiedSchiffPitchfork" | "tvInsidePitchfork"
  | "tvFibRetracement" | "tvFibExtension" | "tvFibChannel" | "tvFibTimeZone"
  | "tvFibSpeedFan" | "tvTrendFibTime" | "tvFibCircles" | "tvFibSpiral"
  | "tvFibSpeedArcs" | "tvFibWedge" | "tvPitchfan" | "tvGannBox"
  | "tvGannSquareFixed" | "tvGannSquare" | "tvGannFan";

export type DrawingToolGroupId =
  | "cursor" | "lines" | "shapes" | "fibonacci" | "patterns"
  | "measurements" | "positions" | "annotations" | "icons";

export type DrawingSettingsProfile = "mode" | "line" | "shape" | "text" | "fib" | "position";
export type DrawingSettingsFeature =
  | "line" | "fill" | "text" | "middle-line" | "fib-levels" | "stats"
  | "trendline-parity" | "drawing-anchor-size" | "price-label" | "time-label" | "channel-levels" | "gann"
  | "regression-inputs" | "regression-style"
  | "anchored-vwap-inputs"
  | "volume-profile-inputs" | "volume-profile-extend-right" | "volume-profile-style"
  | "bars-pattern-style" | "ghost-feed-inputs" | "ghost-feed-style" | "position-forecast-style" | "range-stats" | "range-extend"
  | "coordinates" | "visibility" | "templates";
export type DrawingAlertProjection =
  | "point-price"
  | "range-boundaries"
  | "fib-retracement-levels"
  | "fib-extension-levels"
  | "position-levels";
export type DrawingDynamicAlertProjection =
  | "dynamic-line"
  | "dynamic-channel"
  | "dynamic-fib-channel";

/** A normalized keyboard chord owned by the tool catalog. */
export interface DrawingToolShortcut {
  readonly key: string;
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
}

export interface DrawingToolManifestEntry<TProps = Record<string, unknown>> {
  readonly id: DrawingTool;
  readonly schemaVersion: number;
  readonly displayName: string;
  /** Official TradingView behavior references that must be reviewed before changing the tool. */
  readonly officialDocs: readonly string[];
  readonly group: DrawingToolGroupId | null;
  readonly iconKey: DrawingIconKey;
  readonly shortcuts: readonly DrawingToolShortcut[];
  readonly section?: string;
  readonly persistent: boolean;
  readonly favoriteEligible: boolean;
  readonly preferredForCreation: boolean;
  readonly rollout?: "phase8-wave-a" | "phase8-wave-b" | "phase8-wave-c" | "phase8-wave-d";
  readonly creationMode: DrawingCreationMode;
  readonly handleProfile: DrawingHandleProfile;
  readonly minPoints: number;
  readonly maxPoints?: number;
  readonly styleFamily: StyleFamily;
  readonly defaultProperties: Readonly<{ lineWidth: number } & Partial<TProps>>;
  readonly overlayExtension?: "text-editor";
  /**
   * Location of the inline text target exposed on the chart.  Axis targets are
   * deliberately separate from the generic line midpoint: TradingView lets a
   * user click the price/time badge itself to enter text, while clicking the
   * line body continues to select the drawing.
   */
  readonly selectionTextEditor?:
    | "shape-center"
    | "line-midpoint"
    | "axis-price"
    | "axis-time";
  readonly settingsOverlay?: "position-dialog";
  readonly lifecycleExtension?: "position-resolution";
  readonly dataSnapshot?: "anchor-to-latest" | "between-anchors";
  /** Capture the active symbol's minimum tick size in the immutable snapshot. */
  readonly dataSnapshotTickSize?: boolean;
  /** Optional market-detail capture owned by data-driven drawing families. */
  readonly dataSnapshotDetail?: "volume-profile";
  readonly contentKind?: "table" | "image" | "social";
  readonly magnetEligible: boolean;
  readonly angleConstraint?: "45-degree";
  /** Shift/scale constraint shared by the Gann family. */
  readonly gannScaleConstraint?: "price-bar-ratio";
  readonly gannFamily?: GannFamily;
  readonly pointSimplificationTolerance?: number;
  /** A freeform shape can finish by clicking back on its first visual anchor. */
  readonly freeformCloseOnFirstPoint?: boolean;
  readonly coordinateLabels?: readonly string[];
  /** Whether the Coordinates tab exposes price alongside time/bar values. */
  readonly coordinatePriceEditable: boolean;
  readonly modeInteraction?: "selection" | "pass-through" | "erase" | "demonstration" | "zoom-in";
  readonly settingsProfile: DrawingSettingsProfile;
  readonly settingsFeatures: readonly DrawingSettingsFeature[];
  readonly positionSide?: "long" | "short";
  /** Some projected tools cannot be bounded reliably by the current time scale. */
  readonly viewportCulling: "spatial" | "always-render";
  /** Fixed-price targets that can be snapshotted into the current alert runtime. */
  readonly alertProjection?: DrawingAlertProjection;
  /** Frozen geometry evaluated at every market timestamp. */
  readonly dynamicAlertProjection?: DrawingDynamicAlertProjection;
}

export interface DrawingToolGroupDefinition {
  readonly id: DrawingToolGroupId;
  readonly label: string;
  readonly iconKey: DrawingIconKey;
  readonly defaultTool: DrawingTool;
}

/** Desktop toolbar presentation order; this can differ from the semantic groups. */
export interface DrawingToolbarGroupDefinition extends DrawingToolGroupDefinition {
  readonly toolIds: readonly DrawingTool[];
}

// TradingView's `linetool*` blocks declare `linewidth: 1`, but its renderer
// integrates to ~2.0px of stroke coverage at dpr 1. Our canvas treats
// `lineWidth` as a literal stroke width, so measured coverage was 3.2px at 2
// (60% too heavy) and 1.49px at 1. 1.5 reproduces the reference at 2.0px.
const COMMON_DEFAULTS = Object.freeze({ lineWidth: 2 });
const DRAWING_CATALOG_DOC = "https://www.tradingview.com/support/solutions/43000703396-drawing-tools-available-on-tradingview/";

/**
 * TradingView pitchfork factory defaults (captured from the live charting
 * library on 2026-10-25): the #2962FF accent, a 20% transparency fill, and a
 * single level whose +1/-1 pair draws the parallel rays through B and C.
 */
const PITCHFORK_DEFAULTS = Object.freeze({
  color: "#2962FF",
  lineWidth: 2,
  fillColor: "#2962FF",
  opacity: 0.2,
  channelBackground: true,
  channelLevels: [
    { value: 0.25, enabled: false },
    { value: 0.382, enabled: false },
    { value: 0.5, enabled: true, color: "#089981" },
    { value: 0.618, enabled: false },
    { value: 0.75, enabled: false },
    { value: 1, enabled: true, color: "#2962FF" },
    { value: 1.5, enabled: false },
    { value: 1.75, enabled: false },
    { value: 2, enabled: false },
  ],
});

function tool(
  id: DrawingTool,
  displayName: string,
  group: DrawingToolGroupId | null,
  iconKey: DrawingIconKey,
  creationMode: DrawingCreationMode,
  minPoints: number,
  options: Partial<Omit<DrawingToolManifestEntry, "id" | "displayName" | "group" | "iconKey" | "creationMode" | "minPoints">> = {},
): DrawingToolManifestEntry {
  const persistent = creationMode !== "mode";
  const styleFamily = options.styleFamily ?? "line";
  const settingsProfile = options.settingsProfile ?? (
    !persistent ? "mode" : styleFamily === "shape" ? "shape" : styleFamily === "text" ? "text" : "line"
  );
  const settingsFeatures = options.settingsFeatures ?? (
    settingsProfile === "mode" ? [] : settingsProfile === "position"
      ? ["stats", "line", "price-label", "coordinates", "visibility", "templates"]
      : settingsProfile === "fib"
        ? ["line", "fill", "fib-levels", "coordinates", "visibility", "templates"]
        : settingsProfile === "text"
          ? ["text", "coordinates", "visibility", "templates"]
          : settingsProfile === "shape"
            ? ["line", "fill", "text", "coordinates", "visibility", "templates"]
            : ["line", ...(options.selectionTextEditor ? ["text" as const] : []), "coordinates", "visibility", "templates"]
  );
  return Object.freeze({
    id,
    schemaVersion: 1,
    displayName,
    officialDocs: [DRAWING_CATALOG_DOC],
    group,
    iconKey,
    creationMode,
    minPoints,
    persistent,
    favoriteEligible: persistent,
    preferredForCreation: persistent,
    handleProfile: persistent ? "raw-points" : "none",
    magnetEligible: persistent && creationMode !== "pointer-continuous",
    shortcuts: [],
    viewportCulling: "spatial",
    coordinatePriceEditable: true,
    styleFamily,
    settingsProfile,
    settingsFeatures,
    defaultProperties: COMMON_DEFAULTS,
    ...options,
  });
}

/** Single metadata catalog. Ordering is toolbar ordering within each group. */
export const DRAWING_TOOL_MANIFEST = Object.freeze([
  tool("crosshair", "Cross", "cursor", "crosshair", "mode", 0, { favoriteEligible: true, modeInteraction: "selection", shortcuts: [{ key: "1", shiftKey: true }] }),
  tool("dotCursor", "Dot", "cursor", "dot", "mode", 0, { favoriteEligible: true, modeInteraction: "selection" }),
  tool("cursor", "Arrow", "cursor", "cursor", "mode", 0, { favoriteEligible: true, modeInteraction: "selection" }),
  tool("demonstrationCursor", "Demonstration", "cursor", "presentation", "mode", 0, {
    officialDocs: ["https://www.tradingview.com/support/solutions/43000747626-how-to-draw-temporarily-on-the-chart-demonstration-cursor/"],
    favoriteEligible: true,
    modeInteraction: "demonstration",
  }),
  tool("magicCursor", "Magic", "cursor", "magic", "mode", 0, { favoriteEligible: true, modeInteraction: "selection" }),
  tool("eraser", "Eraser", "cursor", "eraser", "mode", 0, { favoriteEligible: true, modeInteraction: "erase" }),
  tool("measure", "Measure", null, "ruler", "mode", 0, { favoriteEligible: false, modeInteraction: "pass-through" }),
  tool("zoomIn", "Zoom In", "cursor", "target", "mode", 0, { favoriteEligible: true, modeInteraction: "zoom-in" }),

  tool("trendline", "Trendline", "lines", "tvTrendline", "two-point", 2, {
    // Creation defaults measured on TradingView Desktop (2026-10-23): 14px
    // text, midpoint off, stats on the right, top/center text alignment.
    // They are applied only to new objects; existing drawings keep their
    // persisted (or legacy-fallback) values.
    defaultProperties: {
      lineWidth: 2,
      fontSize: 14,
      endpointRadius: 6,
      midpointRadius: 4,
      showMidpoint: true,
      // TV's captured "Stats" instance is Hidden; keep the legacy seven flags
      // model but start new trend lines with none enabled.
      lineStats: [],
      lineStatsPosition: "right",
      textVAlign: "top",
      textHAlign: "center",
    },
    officialDocs: ["https://www.tradingview.com/support/solutions/43000518095-trendline-drawing-tool/"], shortcuts: [{ key: "2", shiftKey: true }, { key: "t", altKey: true }], section: "LINES", selectionTextEditor: "line-midpoint", angleConstraint: "45-degree", dynamicAlertProjection: "dynamic-line", settingsFeatures: ["line", "text", "trendline-parity", "drawing-anchor-size", "coordinates", "visibility", "templates"] }),
  // TradingView factory defaults captured from the live charting library on
  // 2026-10-25 (`createLineToolProperties` for each tool): all line tools start
  // with the #2962FF accent, 2px solid; the ray extends right, the extended
  // line both ways, the trend angle keeps 12px labels.
  tool("ray", "Ray", "lines", "tvRay", "two-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518113-ray-drawing-tool/"], section: "LINES", defaultProperties: { color: "#2962FF", lineWidth: 2, fontSize: 14, endpointRadius: 6, midpointRadius: 4, extend: "right" }, selectionTextEditor: "line-midpoint", dynamicAlertProjection: "dynamic-line", settingsFeatures: ["line", "text", "trendline-parity", "drawing-anchor-size", "coordinates", "visibility", "templates"] }),
  // Info line draws its endpoints through its own plugin path (no shared
  // two-point renderer, no midpoint handle), so it deliberately does NOT
  // declare the anchor-size feature: the settings must never expose a control
  // the renderer ignores.
  tool("infoLine", "Info line", "lines", "tvInfoLine", "two-point", 2, { section: "LINES", dynamicAlertProjection: "dynamic-line", defaultProperties: { color: "#2962FF", lineWidth: 2, fontSize: 14, alwaysShowLineStats: true, lineStats: ["priceRange", "percentChange", "pips", "barsRange", "dateTimeRange", "distance", "angle"], lineStatsPosition: "center" }, settingsFeatures: ["line", "text", "trendline-parity", "coordinates", "visibility", "templates"] }),
  tool("extendedLine", "Extended line", "lines", "tvExtendedLine", "two-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518131-extended-line-drawing-tool/"], section: "LINES", defaultProperties: { color: "#2962FF", lineWidth: 2, fontSize: 14, endpointRadius: 6, midpointRadius: 4, extend: "both" }, selectionTextEditor: "line-midpoint", dynamicAlertProjection: "dynamic-line", settingsFeatures: ["line", "text", "trendline-parity", "drawing-anchor-size", "coordinates", "visibility", "templates"] }),
  tool("trendAngle", "Trend angle", "lines", "tvTrendAngle", "two-point", 2, { section: "LINES", dynamicAlertProjection: "dynamic-line", defaultProperties: { color: "#2962FF", lineWidth: 2, fontSize: 12, extend: "none" }, settingsFeatures: ["line", "trendline-parity", "coordinates", "visibility", "templates"] }),
  tool("horizontal", "Horizontal line", "lines", "tvHorizontal", "one-point", 1, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518124-horizontal-line-drawing-tool/"], shortcuts: [{ key: "3", shiftKey: true }, { key: "h", altKey: true }], defaultProperties: { lineWidth: 2, showPriceLabels: true }, section: "LINES", selectionTextEditor: "axis-price", settingsFeatures: ["line", "text", "price-label", "coordinates", "visibility", "templates"], alertProjection: "point-price" }),
  tool("horizRay", "Horizontal ray", "lines", "tvHorizontalRay", "one-point", 1, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518121-horizontal-ray-drawing-tool/"], shortcuts: [{ key: "j", altKey: true }], defaultProperties: { color: "#2962FF", lineWidth: 2, fontSize: 12, showPriceLabels: true }, section: "LINES", settingsFeatures: ["line", "text", "price-label", "coordinates", "visibility", "templates"], alertProjection: "point-price" }),
  tool("vertical", "Vertical line", "lines", "tvVertical", "one-point", 1, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518093-vertical-line-drawing-tool/"], shortcuts: [{ key: "v", altKey: true }], coordinatePriceEditable: false, defaultProperties: { lineWidth: 2, showTimeLabel: true }, section: "LINES", handleProfile: "none", selectionTextEditor: "axis-time", settingsFeatures: ["line", "text", "time-label", "coordinates", "visibility", "templates"] }),
  tool("crossLine", "Crossline", "lines", "tvCrossline", "one-point", 1, { officialDocs: ["https://www.tradingview.com/support/solutions/43000477747-crossline-drawing-tool/"], shortcuts: [{ key: "c", altKey: true }], defaultProperties: { color: "#2962FF", lineWidth: 2, showPriceLabels: true, showTimeLabel: true }, section: "LINES", settingsFeatures: ["line", "price-label", "time-label", "coordinates", "visibility", "templates"] }),
  tool("channel", "Parallel channel", "lines", "tvParallelChannel", "fixed-multi-point", 2, {
    officialDocs: ["https://www.tradingview.com/support/solutions/43000518117-parallel-channel-drawing-tool/"],
    section: "CHANNELS",
    maxPoints: 3,
    defaultProperties: {
      color: "#2962FF",
      lineWidth: 2,
      // TV factory: fillBackground on, transparency 80 => rgba(41,98,255,0.2),
      // exactly two side lines (baseline 0 and offset 1) and no middle line.
      fillColor: "#2962FF",
      opacity: 0.2,
      channelBackground: true,
      channelLevels: [{ value: 0, enabled: true }, { value: 1, enabled: true }],
      extend: "none",
    },
    selectionTextEditor: "line-midpoint",
    dynamicAlertProjection: "dynamic-channel",
    settingsFeatures: ["line", "fill", "text", "channel-levels", "coordinates", "visibility", "templates"],
  }),
  tool("flatTopBottom", "Flat top/bottom", "lines", "tvFlatTopBottom", "fixed-multi-point", 3, { section: "CHANNELS", maxPoints: 3, rollout: "phase8-wave-a", selectionTextEditor: "line-midpoint", defaultProperties: { lineWidth: 2, fontSize: 12, fillColor: "#FF9800", opacity: 0.2, color: "#FF9800", channelBackground: true, extend: "none" }, settingsFeatures: ["line", "fill", "text", "visibility", "templates"] }),
  tool("disjointChannel", "Disjoint channel", "lines", "tvDisjointChannel", "fixed-multi-point", 4, { section: "CHANNELS", maxPoints: 4, rollout: "phase8-wave-a", selectionTextEditor: "line-midpoint", defaultProperties: { lineWidth: 2, fontSize: 12, fillColor: "#089981", opacity: 0.2, color: "#089981", channelBackground: true, extend: "none" }, settingsFeatures: ["line", "fill", "text", "visibility", "templates"] }),

  tool("brush", "Brush", "shapes", "brush", "pointer-continuous", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000516987-brush-drawing-tool/"], section: "BRUSHES", handleProfile: "endpoints", pointSimplificationTolerance: 0.75 }),
  tool("highlighter", "Highlighter", "shapes", "highlighter", "pointer-continuous", 2, { handleProfile: "endpoints", pointSimplificationTolerance: 0.75, defaultProperties: { lineWidth: 8, opacity: 0.35 } }),
  tool("arrow", "Arrow", "shapes", "arrowUpRight", "two-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518134-arrow-drawing-tool/"], section: "ARROWS" }),
  tool("arrowMarker", "Arrow marker", "shapes", "arrowUpRight", "two-point", 2, { angleConstraint: "45-degree" }),
  tool("arrowMarkUp", "Arrow mark up", "shapes", "arrowUp", "one-point", 1, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518087-arrow-marks-drawing-tools/"] }),
  tool("arrowMarkDown", "Arrow mark down", "shapes", "arrowDown", "one-point", 1, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518087-arrow-marks-drawing-tools/"] }),
  tool("arrowMarkLeft", "Arrow mark left", "shapes", "arrowLeft", "one-point", 1, { preferredForCreation: false }),
  tool("arrowMarkRight", "Arrow mark right", "shapes", "arrowRight", "one-point", 1, { preferredForCreation: false }),
  tool("rectangle", "Rectangle", "shapes", "square", "two-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000516984-rectangle-drawing-tool/"], shortcuts: [{ key: "4", shiftKey: true }, { key: "r", altKey: true, shiftKey: true }], section: "SHAPES", styleFamily: "shape", handleProfile: "rect-8", selectionTextEditor: "shape-center", angleConstraint: "45-degree", settingsFeatures: ["line", "fill", "text", "middle-line", "coordinates", "visibility", "templates"], alertProjection: "range-boundaries" }),
  tool("rotatedRect", "Rotated rectangle", "shapes", "square", "fixed-multi-point", 2, { maxPoints: 3, styleFamily: "shape", selectionTextEditor: "shape-center", angleConstraint: "45-degree" }),
  tool("path", "Path", "shapes", "path", "click-freeform", 2),
  tool("circle", "Circle", "shapes", "circle", "two-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000662172-circle-drawing-tool/"], styleFamily: "shape", selectionTextEditor: "shape-center", angleConstraint: "45-degree" }),
  tool("ellipse", "Ellipse", "shapes", "circle", "two-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000516988-ellipse-drawing-tool/"], styleFamily: "shape", handleProfile: "ellipse-axes-4", selectionTextEditor: "shape-center", angleConstraint: "45-degree" }),
  tool("polyline", "Polyline", "shapes", "pen", "click-freeform", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000516986-polyline-drawing-tool/"], shortcuts: [{ key: "5", shiftKey: true }], styleFamily: "shape", freeformCloseOnFirstPoint: true, settingsFeatures: ["line", "fill", "coordinates", "visibility", "templates"] }),
  tool("triangle", "Triangle", "shapes", "triangle", "fixed-multi-point", 3, { officialDocs: ["https://www.tradingview.com/support/solutions/43000516814-triangle-drawing-tool/"], maxPoints: 3, styleFamily: "shape", selectionTextEditor: "shape-center" }),
  tool("arc", "Arc", "shapes", "spline", "fixed-multi-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000516989-arc-drawing-tool/"], maxPoints: 3, styleFamily: "shape" }),
  tool("curve", "Curve", "shapes", "spline", "click-freeform", 3),
  tool("doubleCurve", "Double curve", "shapes", "doubleCurve", "fixed-multi-point", 2, { maxPoints: 4 }),

  tool("fibRetracement", "Fib Retracement", "fibonacci", "tvFibRetracement", "two-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518158-fibonacci-retracement-drawing-tool/"], shortcuts: [{ key: "f", altKey: true }, { key: "7", shiftKey: true }], section: "FIBONACCI", settingsProfile: "fib", defaultProperties: { lineWidth: 2, fontSize: 12 }, alertProjection: "fib-retracement-levels" }),
  tool("fibExtension", "Trend-Based Fib Extension", "fibonacci", "tvFibExtension", "fixed-multi-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518137-trend-based-fib-extension-drawing-tool/"], maxPoints: 3, section: "FIBONACCI", settingsProfile: "fib", alertProjection: "fib-extension-levels" }),
  tool("fibTimeZone", "Fib Time Zone", "fibonacci", "tvFibTimeZone", "two-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518155-fib-time-zone-drawing-tool/"], rollout: "phase8-wave-a", section: "FIBONACCI", settingsProfile: "fib" }),
  tool("fibChannel", "Fib Channel", "fibonacci", "tvFibChannel", "fixed-multi-point", 3, { maxPoints: 3, rollout: "phase8-wave-b", section: "FIBONACCI", settingsProfile: "fib", dynamicAlertProjection: "dynamic-fib-channel" }),
  tool("fibSpeedFan", "Fib Speed Resistance Fan", "fibonacci", "tvFibSpeedFan", "two-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518156-fib-speed-resistance-fan-drawing-tool/"], rollout: "phase8-wave-b", section: "FIBONACCI", settingsProfile: "fib", angleConstraint: "45-degree" }),
  tool("trendFibTime", "Trend-Based Fib Time", "fibonacci", "tvTrendFibTime", "fixed-multi-point", 3, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518136-trend-based-fib-time-drawing-tool/"], maxPoints: 3, rollout: "phase8-wave-b", section: "FIBONACCI", settingsProfile: "fib" }),
  tool("fibCircles", "Fib Circles", "fibonacci", "tvFibCircles", "two-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518159-fib-circles/"], rollout: "phase8-wave-b", section: "FIBONACCI", settingsProfile: "fib", angleConstraint: "45-degree" }),
  tool("fibSpiral", "Fib Spiral", "fibonacci", "tvFibSpiral", "two-point", 2, { rollout: "phase8-wave-b", section: "FIBONACCI", settingsProfile: "fib", defaultProperties: { lineWidth: 2, color: "#00bcd4" } }),
  tool("fibSpeedArcs", "Fib Speed Resistance Arcs", "fibonacci", "tvFibSpeedArcs", "two-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518157-fib-speed-resistance-arcs/"], rollout: "phase8-wave-b", section: "FIBONACCI", settingsProfile: "fib" }),
  tool("fibWedge", "Fib Wedge", "fibonacci", "tvFibWedge", "fixed-multi-point", 3, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518153-fib-wedge-drawing-tool/"], maxPoints: 3, rollout: "phase8-wave-b", section: "FIBONACCI", settingsProfile: "fib", settingsFeatures: ["line", "fill", "fib-levels", "visibility", "templates"] }),
  tool("pitchfan", "Pitchfan", "fibonacci", "tvPitchfan", "fixed-multi-point", 3, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518143-pitchfan-drawing-tool/"], maxPoints: 3, rollout: "phase8-wave-b", section: "FIBONACCI", settingsProfile: "fib", defaultProperties: { lineWidth: 2, color: "#f23645" } }),
  tool("gannFan", "Gann Fan", "fibonacci", "tvGannFan", "two-point", 2, {
    officialDocs: ["https://www.tradingview.com/support/solutions/43000518151-gann-fan-drawing-tool/"],
    rollout: "phase8-wave-b",
    section: "GANN",
    gannFamily: "fan",
    gannScaleConstraint: "price-bar-ratio",
    defaultProperties: {
      lineWidth: 1.5,
      gann: cloneGannConfig(DEFAULT_GANN_FAN_CONFIG),
    },
    settingsFeatures: ["line", "gann", "coordinates", "visibility", "templates"],
  }),
  tool("gannSquare", "Gann Square", "fibonacci", "tvGannSquare", "two-point", 2, {
    officialDocs: ["https://www.tradingview.com/support/solutions/43000518149-gann-square-drawing-tool/"],
    rollout: "phase8-wave-b",
    section: "GANN",
    styleFamily: "shape",
    gannFamily: "square",
    gannScaleConstraint: "price-bar-ratio",
    defaultProperties: {
      lineWidth: 1.5,
      gann: {
        ...cloneGannConfig(DEFAULT_GANN_SQUARE_CONFIG),
        family: "square",
        showRanges: true,
      },
    },
    settingsFeatures: ["line", "gann", "coordinates", "visibility", "templates"],
  }),
  tool("gannSquareFixed", "Gann Square Fixed", "fibonacci", "tvGannSquareFixed", "two-point", 2, {
    officialDocs: ["https://www.tradingview.com/support/solutions/43000791675-gann-square-fixed-drawing-tool/"],
    rollout: "phase8-wave-b",
    section: "GANN",
    styleFamily: "shape",
    gannFamily: "square",
    gannScaleConstraint: "price-bar-ratio",
    defaultProperties: {
      lineWidth: 1.5,
      gann: cloneGannConfig(DEFAULT_GANN_SQUARE_CONFIG),
    },
    settingsFeatures: ["line", "gann", "coordinates", "visibility", "templates"],
  }),
  tool("gannBox", "Gann Box", "fibonacci", "tvGannBox", "two-point", 2, {
    officialDocs: ["https://www.tradingview.com/support/solutions/43000518152-gann-box-drawing-tool/"],
    rollout: "phase8-wave-b",
    section: "GANN",
    styleFamily: "shape",
    gannFamily: "box",
    gannScaleConstraint: "price-bar-ratio",
    defaultProperties: {
      lineWidth: 1.5,
      gann: cloneGannConfig(DEFAULT_GANN_BOX_CONFIG),
    },
    settingsFeatures: ["line", "gann", "coordinates", "visibility", "templates"],
  }),
  tool("pitchfork", "Pitchfork", "lines", "tvPitchfork", "fixed-multi-point", 3, { section: "PITCHFORKS", maxPoints: 3, rollout: "phase8-wave-b", defaultProperties: PITCHFORK_DEFAULTS, settingsFeatures: ["line", "fill", "channel-levels", "coordinates", "visibility", "templates"] }),
  tool("insidePitchfork", "Inside Pitchfork", "lines", "tvInsidePitchfork", "fixed-multi-point", 3, { section: "PITCHFORKS", maxPoints: 3, rollout: "phase8-wave-b", defaultProperties: PITCHFORK_DEFAULTS, settingsFeatures: ["line", "fill", "channel-levels", "coordinates", "visibility", "templates"] }),
  tool("schiffPitchfork", "Schiff Pitchfork", "lines", "tvSchiffPitchfork", "fixed-multi-point", 3, { section: "PITCHFORKS", maxPoints: 3, rollout: "phase8-wave-b", defaultProperties: PITCHFORK_DEFAULTS, settingsFeatures: ["line", "fill", "channel-levels", "coordinates", "visibility", "templates"] }),
  tool("modifiedSchiffPitchfork", "Modified Schiff Pitchfork", "lines", "tvModifiedSchiffPitchfork", "fixed-multi-point", 3, { section: "PITCHFORKS", maxPoints: 3, rollout: "phase8-wave-b", defaultProperties: PITCHFORK_DEFAULTS, settingsFeatures: ["line", "fill", "channel-levels", "coordinates", "visibility", "templates"] }),
  tool("fib", "Fib (legacy)", "fibonacci", "fib", "two-point", 2, { preferredForCreation: false, settingsProfile: "fib", alertProjection: "fib-retracement-levels" }),
  tool("cyclicLines", "Cyclic lines", "patterns", "vertical", "two-point", 2, { rollout: "phase8-wave-a" }),
  tool("abcdPattern", "ABCD Pattern", "patterns", "path", "fixed-multi-point", 4, { maxPoints: 4, rollout: "phase8-wave-c", styleFamily: "shape", coordinateLabels: ["A", "B", "C", "D"], settingsFeatures: ["line", "fill", "text", "coordinates", "visibility", "templates"] }),
  tool("xabcdPattern", "XABCD Pattern", "patterns", "path", "fixed-multi-point", 5, { maxPoints: 5, rollout: "phase8-wave-c", styleFamily: "shape", coordinateLabels: ["X", "A", "B", "C", "D"], settingsFeatures: ["line", "fill", "text", "coordinates", "visibility", "templates"] }),
  tool("cypherPattern", "Cypher Pattern", "patterns", "path", "fixed-multi-point", 5, { officialDocs: ["https://www.tradingview.com/support/solutions/43000791680-cypher-pattern-drawing-tool/"], maxPoints: 5, rollout: "phase8-wave-c", styleFamily: "shape", coordinateLabels: ["X", "A", "B", "C", "D"], settingsFeatures: ["line", "fill", "text", "coordinates", "visibility", "templates"] }),
  tool("trianglePattern", "Triangle Pattern", "patterns", "triangle", "fixed-multi-point", 4, { maxPoints: 4, rollout: "phase8-wave-c", styleFamily: "shape", coordinateLabels: ["1", "2", "3", "4"], settingsFeatures: ["line", "fill", "text", "coordinates", "visibility", "templates"] }),
  tool("threeDrivesPattern", "Three Drives Pattern", "patterns", "path", "fixed-multi-point", 7, { maxPoints: 7, rollout: "phase8-wave-c", styleFamily: "shape", coordinateLabels: ["X", "1", "A", "2", "B", "3", "C"], settingsFeatures: ["line", "fill", "text", "coordinates", "visibility", "templates"] }),
  tool("headShouldersPattern", "Head and Shoulders", "patterns", "branch", "fixed-multi-point", 7, { maxPoints: 7, rollout: "phase8-wave-c", styleFamily: "shape", coordinateLabels: ["Start", "Left shoulder", "Neck 1", "Head", "Neck 2", "Right shoulder", "End"], settingsFeatures: ["line", "fill", "text", "coordinates", "visibility", "templates"] }),
  tool("elliottImpulse", "Elliott Impulse Wave", "patterns", "path", "fixed-multi-point", 6, { maxPoints: 6, rollout: "phase8-wave-c", coordinateLabels: ["Start", "1", "2", "3", "4", "5"] }),
  tool("elliottTriangle", "Elliott Triangle Wave", "patterns", "triangle", "fixed-multi-point", 6, { maxPoints: 6, rollout: "phase8-wave-c", coordinateLabels: ["Start", "A", "B", "C", "D", "E"] }),
  tool("elliottTripleCombo", "Elliott Triple Combo Wave", "patterns", "path", "fixed-multi-point", 6, { maxPoints: 6, rollout: "phase8-wave-c", coordinateLabels: ["Start", "W", "X", "Y", "X", "Z"] }),
  tool("elliottCorrection", "Elliott Correction Wave", "patterns", "path", "fixed-multi-point", 4, { maxPoints: 4, rollout: "phase8-wave-c", coordinateLabels: ["Start", "A", "B", "C"] }),
  tool("elliottDoubleCombo", "Elliott Double Combo Wave", "patterns", "path", "fixed-multi-point", 4, { maxPoints: 4, rollout: "phase8-wave-c", coordinateLabels: ["Start", "W", "X", "Y"] }),
  tool("timeCycles", "Time Cycles", "patterns", "circle", "two-point", 2, { rollout: "phase8-wave-c" }),
  tool("sineLine", "Sine Line", "patterns", "spline", "two-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000791685-sine-line-drawing-tool/"], rollout: "phase8-wave-c" }),
  tool("anchoredVWAP", "Anchored VWAP", "lines", "trend", "one-point", 1, {
    officialDocs: ["https://www.tradingview.com/support/solutions/43000669764-anchored-vwap-drawing-tool/"],
    rollout: "phase8-wave-d",
    dataSnapshot: "anchor-to-latest",
    defaultProperties: { ...COMMON_DEFAULTS, anchoredVwapSource: "hlc3", anchoredVwapCalculateBands: true, anchoredVwapBandMultiplier: 1, showPriceLabels: false },
    settingsFeatures: ["anchored-vwap-inputs", "line", "price-label", "coordinates", "visibility", "templates"],
  }),
  tool("regressionTrend", "Regression Trend", "lines", "tvRegressionTrend", "two-point", 2, {
    officialDocs: ["https://www.tradingview.com/support/solutions/43000518108-regression-trend-drawing-tool/"],
    section: "CHANNELS",
    rollout: "phase8-wave-d",
    dataSnapshot: "between-anchors",
    coordinatePriceEditable: false,
    coordinateLabels: ["Point 1", "Point 2"],
    defaultProperties: {
      // TV factory: one 1px solid regression line; deviation channels default off.
      lineWidth: 2,
      ...DEFAULT_REGRESSION_TREND_CONFIG,
    },
    settingsFeatures: [
      "regression-inputs",
      "line",
      "regression-style",
      "coordinates",
      "visibility",
      "templates",
    ],
  }),
  tool("fixedVolumeProfile", "Fixed Range Volume Profile", "measurements", "ruler", "two-point", 2, {
    officialDocs: ["https://www.tradingview.com/support/solutions/43000707985-fixed-range-volume-profile-drawing-tool/", "https://www.tradingview.com/support/solutions/43000502040-volume-profile-indicators-basic-concepts/"],
    rollout: "phase8-wave-d",
    dataSnapshot: "anchor-to-latest",
    dataSnapshotDetail: "volume-profile",
    styleFamily: "shape",
    settingsFeatures: ["volume-profile-inputs", "volume-profile-extend-right", "line", "fill", "volume-profile-style", "coordinates", "visibility", "templates"],
    defaultProperties: {
      lineWidth: 1.5,
      ...DEFAULT_VOLUME_PROFILE_CONFIG,
    },
  }),
  tool("anchoredVolumeProfile", "Anchored Volume Profile", "measurements", "ruler", "one-point", 1, {
    officialDocs: ["https://www.tradingview.com/support/solutions/43000707989-anchored-volume-profile-drawing-tool/", "https://www.tradingview.com/support/solutions/43000502040-volume-profile-indicators-basic-concepts/"],
    rollout: "phase8-wave-d",
    dataSnapshot: "anchor-to-latest",
    dataSnapshotDetail: "volume-profile",
    styleFamily: "shape",
    defaultProperties: {
      lineWidth: 1.5,
      ...DEFAULT_VOLUME_PROFILE_CONFIG,
    },
    settingsFeatures: ["volume-profile-inputs", "line", "fill", "volume-profile-style", "coordinates", "visibility", "templates"],
  }),
  tool("barsPattern", "Bars Pattern", "measurements", "path", "two-point", 2, {
    officialDocs: ["https://www.tradingview.com/support/solutions/43000517006-bars-pattern/"],
    rollout: "phase8-wave-d",
    dataSnapshot: "between-anchors",
    defaultProperties: {
      color: "#5091CC",
      lineWidth: 1,
      barsPatternMode: 0,
      barsPatternMirrored: false,
      barsPatternFlipped: false,
      opacity: 1,
    },
    settingsFeatures: ["bars-pattern-style", "coordinates", "visibility", "templates"],
  }),
  tool("ghostFeed", "Ghost Feed", "measurements", "path", "two-point", 2, {
    officialDocs: ["https://www.tradingview.com/support/solutions/43000748168-ghost-feed-drawing-tool/"],
    rollout: "phase8-wave-d",
    dataSnapshot: "between-anchors",
    dataSnapshotTickSize: true,
    defaultProperties: {
      lineWidth: 1,
      ghostFeedAverageHL: 20,
      ghostFeedVariance: 50,
      ghostFeedUpColor: "#ACE5DC",
      ghostFeedDownColor: "#FAA1A4",
      ghostFeedBorderUpColor: "#089981",
      ghostFeedBorderDownColor: "#F23645",
      ghostFeedWickColor: "#808080",
      ghostFeedDrawBorder: true,
      ghostFeedDrawWick: true,
      ghostFeedTransparency: 50,
    },
    settingsFeatures: ["ghost-feed-inputs", "ghost-feed-style", "coordinates", "visibility", "templates"],
  }),
  tool("forecast", "Position forecast", "measurements", "trend", "two-point", 2, {
    officialDocs: ["https://www.tradingview.com/support/solutions/43000517004-position-forecast-drawing-tool/"],
    rollout: "phase8-wave-d",
    defaultProperties: {
      color: "#2962FF",
      lineWidth: 2,
      opacity: 1,
      forecastSourceTextColor: "#ffffff",
      forecastSourceBackgroundColor: "#2962FF",
      forecastSourceBorderColor: "#2962FF",
      forecastTargetTextColor: "#ffffff",
      forecastTargetBackgroundColor: "#2962FF",
      forecastTargetBorderColor: "#2962FF",
      forecastSuccessTextColor: "#ffffff",
      forecastFailureTextColor: "#ffffff",
      forecastSuccessBackgroundColor: "#4caf50",
      forecastFailureBackgroundColor: "#F23645",
      forecastTransparency: 10,
    },
    settingsFeatures: ["position-forecast-style", "coordinates", "visibility", "templates"],
  }),
  tool("sector", "Sector", "measurements", "spline", "fixed-multi-point", 3, { maxPoints: 3, rollout: "phase8-wave-d", styleFamily: "shape", settingsFeatures: ["line", "fill", "coordinates", "visibility", "templates"] }),
  tool("priceRange", "Price range", "measurements", "ruler", "two-point", 2, { rollout: "phase8-wave-a", styleFamily: "shape", selectionTextEditor: "shape-center", settingsFeatures: ["line", "fill", "range-extend", "range-stats", "text", "coordinates", "visibility", "templates"] }),
  tool("dateRange", "Date range", "measurements", "ruler", "two-point", 2, { rollout: "phase8-wave-a", styleFamily: "shape", selectionTextEditor: "shape-center", settingsFeatures: ["line", "fill", "range-extend", "range-stats", "text", "coordinates", "visibility", "templates"] }),
  tool("datePriceRange", "Date and price range", "measurements", "ruler", "two-point", 2, { rollout: "phase8-wave-a", styleFamily: "shape", selectionTextEditor: "shape-center", settingsFeatures: ["line", "fill", "range-stats", "text", "coordinates", "visibility", "templates"] }),
  tool("long", "Long position", "positions", "long", "one-point", 1, { shortcuts: [{ key: "8", shiftKey: true }], handleProfile: "position-6", settingsOverlay: "position-dialog", lifecycleExtension: "position-resolution", settingsProfile: "position", positionSide: "long", viewportCulling: "always-render", defaultProperties: { ...COMMON_DEFAULTS, showPriceLabels: true }, coordinateLabels: ["Entry", "Target", "Stop"], alertProjection: "position-levels" }),
  tool("short", "Short position", "positions", "short", "one-point", 1, { shortcuts: [{ key: "9", shiftKey: true }], handleProfile: "position-6", settingsOverlay: "position-dialog", lifecycleExtension: "position-resolution", settingsProfile: "position", positionSide: "short", viewportCulling: "always-render", defaultProperties: { ...COMMON_DEFAULTS, showPriceLabels: true }, coordinateLabels: ["Entry", "Target", "Stop"], alertProjection: "position-levels" }),
  tool("text", "Text", "annotations", "text", "one-point", 1, { officialDocs: ["https://www.tradingview.com/support/solutions/43000516983-text-drawing-tool/"], shortcuts: [{ key: "6", shiftKey: true }], styleFamily: "text", handleProfile: "none", overlayExtension: "text-editor" }),
  tool("emoji", "Emoji", "icons", "emoji", "one-point", 1, {
    officialDocs: ["https://www.tradingview.com/support/solutions/43000662396-how-to-chart-with-emojis/"],
    styleFamily: "text",
    defaultProperties: { lineWidth: 1.5, text: "😊", fontSize: 32 },
  }),
  tool("note", "Note", "annotations", "text", "one-point", 1, { officialDocs: ["https://www.tradingview.com/support/solutions/43000737571-note-drawing-tool/"], rollout: "phase8-wave-a", styleFamily: "text", overlayExtension: "text-editor" }),
  tool("anchoredNote", "Anchored Note", "annotations", "pin", "one-point", 1, { officialDocs: [DRAWING_CATALOG_DOC], rollout: "phase8-wave-a", styleFamily: "text", overlayExtension: "text-editor" }),
  tool("priceNote", "Price note", "annotations", "text", "two-point", 2, { rollout: "phase8-wave-a", styleFamily: "text", selectionTextEditor: "line-midpoint", angleConstraint: "45-degree", settingsFeatures: ["line", "text", "coordinates", "visibility", "templates"], alertProjection: "point-price" }),
  tool("pin", "Pin", "annotations", "pin", "one-point", 1, { rollout: "phase8-wave-a", styleFamily: "text", overlayExtension: "text-editor" }),
  tool("table", "Table", "annotations", "square", "two-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000744162-table-drawing-tool/"], rollout: "phase8-wave-d", contentKind: "table", styleFamily: "shape", handleProfile: "table-grid", defaultProperties: { lineWidth: 1.5, content: { kind: "table", cells: [["Header", "Value"], ["Row", "—"]] } }, settingsFeatures: ["line", "fill", "text", "coordinates", "visibility", "templates"] }),
  tool("callout", "Callout", "annotations", "text", "two-point", 2, { officialDocs: ["https://www.tradingview.com/support/solutions/43000516978-callout-drawing-tool/"], rollout: "phase8-wave-a", styleFamily: "shape", selectionTextEditor: "shape-center" }),
  tool("comment", "Comment", "annotations", "text", "one-point", 1, { officialDocs: ["https://www.tradingview.com/support/solutions/43000516981-comment-drawing-tool/"], rollout: "phase8-wave-a", styleFamily: "text", overlayExtension: "text-editor" }),
  tool("priceLabel", "Price label", "annotations", "text", "one-point", 1, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518083-price-label/"], rollout: "phase8-wave-a", styleFamily: "text", overlayExtension: "text-editor", alertProjection: "point-price" }),
  tool("signpost", "Signpost", "annotations", "text", "one-point", 1, { rollout: "phase8-wave-a", styleFamily: "text", overlayExtension: "text-editor" }),
  tool("flag", "Flag mark", "annotations", "text", "one-point", 1, { officialDocs: ["https://www.tradingview.com/support/solutions/43000518085-flag-mark-drawing-tool/"], rollout: "phase8-wave-a", styleFamily: "text", overlayExtension: "text-editor" }),
  tool("image", "Image", "annotations", "square", "two-point", 2, { rollout: "phase8-wave-d", contentKind: "image", styleFamily: "shape", handleProfile: "corner-box-4", defaultProperties: { lineWidth: 1.5, content: { kind: "image", alt: "Image" } }, settingsFeatures: ["line", "fill", "text", "coordinates", "visibility", "templates"] }),
  tool("socialEmbed", "X post / idea", "annotations", "text", "one-point", 1, { rollout: "phase8-wave-d", contentKind: "social", styleFamily: "text", overlayExtension: "text-editor" }),
] satisfies readonly DrawingToolManifestEntry[]);

export const DRAWING_TOOL_GROUPS = Object.freeze([
  { id: "cursor", label: "Cursor", iconKey: "crosshair", defaultTool: "crosshair" },
  { id: "lines", label: "Trend line", iconKey: "trend", defaultTool: "trendline" },
  { id: "shapes", label: "Rectangle", iconKey: "square", defaultTool: "rectangle" },
  { id: "fibonacci", label: "Fib Retracement", iconKey: "fib", defaultTool: "fibRetracement" },
  { id: "patterns", label: "Patterns", iconKey: "vertical", defaultTool: "cyclicLines" },
  { id: "measurements", label: "Ranges", iconKey: "ruler", defaultTool: "datePriceRange" },
  { id: "positions", label: "Long position", iconKey: "long", defaultTool: "long" },
  { id: "annotations", label: "Text", iconKey: "text", defaultTool: "text" },
  { id: "icons", label: "Icons", iconKey: "emoji", defaultTool: "emoji" },
] satisfies readonly DrawingToolGroupDefinition[]);

/**
 * TradingView-style desktop categories and ordering. Position tools are shown
 * inside Prediction and Measurement, and Anchored VWAP is presented there too,
 * while their semantic manifest groups remain available to other surfaces.
 */
export const DRAWING_TOOLBAR_GROUPS = Object.freeze([
  {
    id: "cursor", label: "Cursor", iconKey: "crosshair", defaultTool: "crosshair",
    // TradingView lists Highlighter inside its cursor flyout *and* inside
    // Geometric Shapes; the 2026-10-14 capture of the logged-in toolbar shows
    // both. A tool may therefore appear in more than one group — the rail is a
    // shortcut surface, not a partition of the manifest.
    toolIds: ["crosshair", "dotCursor", "cursor", "highlighter", "eraser"],
  },
  {
    id: "lines", label: "Trend line", iconKey: "trend", defaultTool: "trendline",
    toolIds: ["trendline", "ray", "infoLine", "extendedLine", "trendAngle", "horizontal", "horizRay", "vertical", "crossLine", "channel", "regressionTrend", "flatTopBottom", "disjointChannel", "pitchfork", "schiffPitchfork", "modifiedSchiffPitchfork", "insidePitchfork"],
  },
  {
    id: "fibonacci", label: "Fib Retracement", iconKey: "fib", defaultTool: "fibRetracement",
    toolIds: ["fibRetracement", "fibExtension", "fibChannel", "fibTimeZone", "fibSpeedFan", "trendFibTime", "fibCircles", "fibSpiral", "fibSpeedArcs", "fibWedge", "pitchfan", "gannBox", "gannSquareFixed", "gannSquare", "gannFan"],
  },
  {
    id: "patterns", label: "Patterns", iconKey: "vertical", defaultTool: "xabcdPattern",
    toolIds: ["xabcdPattern", "cypherPattern", "headShouldersPattern", "abcdPattern", "trianglePattern", "threeDrivesPattern", "elliottImpulse", "elliottCorrection", "elliottTriangle", "elliottDoubleCombo", "elliottTripleCombo", "cyclicLines", "timeCycles", "sineLine"],
  },
  {
    id: "measurements", label: "Ranges", iconKey: "ruler", defaultTool: "long",
    toolIds: ["long", "short", "forecast", "barsPattern", "ghostFeed", "sector", "anchoredVWAP", "fixedVolumeProfile", "anchoredVolumeProfile", "priceRange", "dateRange", "datePriceRange"],
  },
  {
    id: "shapes", label: "Rectangle", iconKey: "square", defaultTool: "brush",
    toolIds: ["brush", "highlighter", "arrowMarker", "arrow", "arrowMarkUp", "arrowMarkDown", "rectangle", "rotatedRect", "path", "circle", "ellipse", "polyline", "triangle", "arc", "curve", "doubleCurve"],
  },
  {
    id: "annotations", label: "Text", iconKey: "text", defaultTool: "text",
    toolIds: ["text", "note", "anchoredNote", "priceNote", "pin", "table", "callout", "comment", "priceLabel", "signpost", "flag", "image", "socialEmbed"],
  },
  {
    id: "icons", label: "Icons", iconKey: "emoji", defaultTool: "emoji",
    toolIds: ["emoji"],
  },
] satisfies readonly DrawingToolbarGroupDefinition[]);

/** Direct chart utilities shown after the drawing categories on the desktop rail. */
export const DRAWING_TOOLBAR_UTILITIES = Object.freeze(["measure"] as const);

const manifestById = new Map<DrawingTool, DrawingToolManifestEntry>();
const toolByShortcut = new Map<string, DrawingTool>();

function shortcutSignature(shortcut: DrawingToolShortcut): string {
  const key = shortcut.key.length === 1
    ? shortcut.key.toLowerCase()
    : shortcut.key;
  return [
    shortcut.ctrlKey === true ? "ctrl" : "",
    shortcut.metaKey === true ? "meta" : "",
    shortcut.altKey === true ? "alt" : "",
    shortcut.shiftKey === true ? "shift" : "",
    key,
  ].join("+");
}

for (const definition of DRAWING_TOOL_MANIFEST) {
  if (manifestById.has(definition.id)) throw new Error(`Duplicate drawing tool id: ${definition.id}`);
  manifestById.set(definition.id, definition);
  for (const shortcut of definition.shortcuts) {
    const signature = shortcutSignature(shortcut);
    const existing = toolByShortcut.get(signature);
    if (existing) {
      throw new Error(
        `Duplicate drawing tool shortcut ${formatDrawingToolShortcut(shortcut)}: ${existing}, ${definition.id}`,
      );
    }
    toolByShortcut.set(signature, definition.id);
  }
}
if (manifestById.size !== ALL_DRAWING_TOOL_IDS.length || ALL_DRAWING_TOOL_IDS.some((id) => !manifestById.has(id))) {
  throw new Error("Drawing tool manifest is incomplete");
}

export function getDrawingToolManifestEntry(toolId: DrawingTool): DrawingToolManifestEntry {
  const definition = manifestById.get(toolId);
  if (!definition) throw new Error(`Unknown drawing tool: ${toolId}`);
  return definition;
}

/** Resolve a key event shape without duplicating tool knowledge in UI hooks. */
export function getDrawingToolForShortcut(
  shortcut: DrawingToolShortcut,
): DrawingTool | undefined {
  return toolByShortcut.get(shortcutSignature(shortcut));
}

export function formatDrawingToolShortcut(
  shortcut: DrawingToolShortcut,
): string {
  const parts: string[] = [];
  if (shortcut.ctrlKey) parts.push("Ctrl");
  if (shortcut.metaKey) parts.push("Meta");
  if (shortcut.altKey) parts.push("Alt");
  if (shortcut.shiftKey) parts.push("Shift");
  parts.push(shortcut.key.length === 1 ? shortcut.key.toUpperCase() : shortcut.key);
  return parts.join(" + ");
}

export function getDrawingToolPositionSide(
  toolId: DrawingTool,
): "long" | "short" | undefined {
  return getDrawingToolManifestEntry(toolId).positionSide;
}

/**
 * TradingView prints shortcuts per tool and leaves the slot empty for tools it
 * does not bind. Measured from the live flyout (2026-11-11): the Line group prints
 * `Alt + T`, `Alt + H`, `Alt + J`, `Alt + V`, `Alt + C`, and leaves Ray /
 * Info Line / Extended Line / Trend Angle empty. So the advertised shape is a bare `Alt`
 * chord; the `Shift`+digit family and `Alt`+`Shift` chords stay bound but are
 * not printed — showing them would claim discoverability TradingView does not
 * offer.
 */
function advertisedShortcut(toolId: DrawingTool): DrawingToolShortcut | undefined {
  return getDrawingToolManifestEntry(toolId).shortcuts.find(
    (shortcut) =>
      shortcut.altKey === true &&
      shortcut.shiftKey !== true &&
      shortcut.ctrlKey !== true &&
      shortcut.metaKey !== true,
  );
}

export function isDrawingToolShortcutVisible(toolId: DrawingTool): boolean {
  return advertisedShortcut(toolId) !== undefined;
}

/** Format the shortcut TradingView prints for this tool, or "" when it prints none. */
export function formatVisibleDrawingToolShortcut(toolId: DrawingTool): string {
  const shortcut = advertisedShortcut(toolId);
  return shortcut ? formatDrawingToolShortcut(shortcut) : "";
}

/** Tools whose flyout row advertises a shortcut, in manifest order. */
export const VISIBLE_TOOL_SHORTCUTS: readonly DrawingTool[] = Object.freeze(
  DRAWING_TOOL_MANIFEST.filter((entry) => advertisedShortcut(entry.id) !== undefined)
    .map((entry) => entry.id),
);

/** Creation-only kill switch. Adapters/codecs remain active for saved drawings. */
export function isDrawingToolCreationEnabled(
  toolId: DrawingTool,
  phase8WaveAEnabled = process.env.NEXT_PUBLIC_DRAWING_PHASE8_WAVE_A !== "false",
  phase8WaveBEnabled = process.env.NEXT_PUBLIC_DRAWING_PHASE8_WAVE_B !== "false",
  phase8WaveCEnabled = process.env.NEXT_PUBLIC_DRAWING_PHASE8_WAVE_C !== "false",
  phase8WaveDEnabled = process.env.NEXT_PUBLIC_DRAWING_PHASE8_WAVE_D !== "false",
): boolean {
  const definition = getDrawingToolManifestEntry(toolId);
  if (definition.rollout === "phase8-wave-a") return phase8WaveAEnabled;
  if (definition.rollout === "phase8-wave-b") return phase8WaveBEnabled;
  if (definition.rollout === "phase8-wave-c") return phase8WaveCEnabled;
  if (definition.rollout === "phase8-wave-d") return phase8WaveDEnabled;
  return true;
}

export const DRAWING_TOOLS: DrawingTool[] = DRAWING_TOOL_MANIFEST.filter((entry) => entry.persistent).map((entry) => entry.id);
export const MODE_TOOLS: DrawingTool[] = DRAWING_TOOL_MANIFEST.filter((entry) => !entry.persistent).map((entry) => entry.id);
export const SHAPE_TOOLS: DrawingTool[] = DRAWING_TOOL_MANIFEST.filter((entry) => entry.styleFamily === "shape").map((entry) => entry.id);

export function styleFamily(toolId: DrawingTool): StyleFamily {
  return getDrawingToolManifestEntry(toolId).styleFamily;
}

export function normalizeFavoriteDrawingTools(tools: readonly string[]): DrawingTool[] {
  const seen = new Set<string>();
  const result: DrawingTool[] = [];
  for (const id of tools) {
    const definition = manifestById.get(id as DrawingTool);
    if (!definition?.favoriteEligible || seen.has(id)) continue;
    seen.add(id);
    result.push(definition.id);
  }
  return result;
}
