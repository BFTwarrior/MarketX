import type {
  DrawingKind,
  DrawingStyle as LibraryStyle,
} from "lightweight-charts-drawing";
import { factoryStyleFor, OVERLAY_SPECS } from "lightweight-charts-drawing";
import type { Drawing, DrawingTool, Point } from "@/types";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";

/** Keep MarketLens metadata in the public model; this is only the package view. */
export interface DeepentropyDrawing {
  id: string;
  kind: DrawingKind;
  points: Point[];
  style: Partial<LibraryStyle> & { text?: string };
  locked?: boolean;
  hidden?: boolean;
  name?: string;
  text?: string;
  visibility?: unknown;
}

/**
 * Line / channel / pitchfork tools are deliberately NOT delegated to
 * `lightweight-charts-drawing`: the package renders its own anchors and hangs
 * hover off its own element, which MarketLens's overlay canvas covers, and its
 * anchor fill reads `chart.options().layout.background` (so it does not follow
 * the app theme). Those 17 tools are rendered by the MarketLens canvas layer
 * instead, which gives every one of them the same TV anchor hover halo, the
 * same theme-aware anchor fill, and a single render source.
 */
export const CANVAS_OWNED_DRAWING_TOOLS: readonly DrawingTool[] = Object.freeze([
  "trendline",
  "ray",
  "extendedLine",
  "infoLine",
  "trendAngle",
  "horizontal",
  "horizRay",
  "vertical",
  "crossLine",
  "channel",
  "regressionTrend",
  "flatTopBottom",
  "disjointChannel",
  "pitchfork",
  "schiffPitchfork",
  "modifiedSchiffPitchfork",
  "insidePitchfork",
]);

const CANVAS_OWNED_TOOLS = new Set<DrawingTool>(CANVAS_OWNED_DRAWING_TOOLS);

const TOOL_TO_KIND: Partial<Record<DrawingTool, DrawingKind>> = {
  rectangle: "rectangle",
  rotatedRect: "rotated-rectangle",
  circle: "circle",
  ellipse: "ellipse",
  triangle: "triangle",
  polyline: "polyline",
  curve: "curve",
  doubleCurve: "double-curve",
  arc: "arc",
  fib: "fib-retracement",
  fibRetracement: "fib-retracement",
  fibExtension: "trend-based-fib-extension",
  trendFibTime: "trend-based-fib-time",
  timeCycles: "time-cycles",
  sineLine: "sine-line",
  fibTimeZone: "fib-time-zone",
  cyclicLines: "cyclic-lines",
  fibChannel: "fib-channel",
  fibSpeedFan: "fib-speed-resistance-fan",
  fibSpeedArcs: "fib-speed-resistance-arcs",
  fibCircles: "fib-circles",
  fibSpiral: "fib-spiral",
  fibWedge: "fib-wedge",
  pitchfan: "pitchfan",
  arrow: "arrow",
  arrowMarker: "arrow-marker",
  arrowMarkUp: "arrow-mark-up",
  arrowMarkDown: "arrow-mark-down",
  priceRange: "price-range",
  dateRange: "date-range",
  datePriceRange: "date-and-price-range",
  note: "note",
  priceNote: "price-note",
  pin: "pin",
  callout: "callout",
  comment: "comment",
  priceLabel: "price-label",
  signpost: "signpost",
  flag: "flag-mark",
  abcdPattern: "abcd-pattern",
  xabcdPattern: "xabcd-pattern",
  cypherPattern: "cypher-pattern",
  headShouldersPattern: "head-and-shoulders",
  trianglePattern: "triangle-pattern",
  threeDrivesPattern: "three-drives-pattern",
  elliottImpulse: "elliott-impulse",
  elliottCorrection: "elliott-correction",
  elliottTriangle: "elliott-triangle",
  elliottDoubleCombo: "elliott-double-combo",
  elliottTripleCombo: "elliott-triple-combo",
  brush: "brush",
  highlighter: "highlighter",
  path: "path",
};

const KIND_TO_TOOL = new Map<DrawingKind, DrawingTool>();
for (const [tool, kind] of Object.entries(TOOL_TO_KIND) as [DrawingTool, DrawingKind][]) {
  // Some MarketLens aliases intentionally resolve to one library kind. Prefer
  // the manifest's creation-canonical tool (e.g. fibRetracement over the
  // legacy fib alias) so package-created objects inherit the right defaults.
  const current = KIND_TO_TOOL.get(kind);
  if (
    !current ||
    (getDrawingToolManifestEntry(tool).preferredForCreation &&
      !getDrawingToolManifestEntry(current).preferredForCreation)
  ) {
    KIND_TO_TOOL.set(kind, tool);
  }
}

function validGeometry(kind: DrawingKind, points: readonly Point[]): boolean {
  const spec = OVERLAY_SPECS[kind];
  if (!spec) return false;
  return spec.variableLength || spec.freehand
    ? points.length >= spec.pointCount
    : points.length === spec.pointCount;
}

export function deepentropyKindForTool(tool: DrawingTool): DrawingKind | null {
  // Canvas-owned line/channel/pitchfork tools never delegate, even if a kind
  // mapping is added back by accident: the canvas layer owns their anchors,
  // hover halo and theme-aware anchor fill.
  if (CANVAS_OWNED_TOOLS.has(tool)) return null;
  return TOOL_TO_KIND[tool] ?? null;
}

/**
 * Only hand a tool to the library when its placement contract matches the
 * MarketLens tool manifest. This prevents a package's different click count
 * (for example, a three-anchor channel versus MarketLens's four-anchor
 * disjoint channel) from silently changing the user's gesture.
 */
export function deepentropySupportsTool(tool: DrawingTool): boolean {
  const kind = deepentropyKindForTool(tool);
  if (!kind) return false;
  const entry = getDrawingToolManifestEntry(tool);
  const spec = OVERLAY_SPECS[kind];
  const pointCountMatches = spec && (
    entry.minPoints === spec.pointCount ||
    (entry.creationMode === "fixed-multi-point" &&
      entry.minPoints <= spec.pointCount &&
      spec.pointCount <= (entry.maxPoints ?? entry.minPoints))
  );
  if (!spec || !pointCountMatches) return false;
  if (entry.styleFamily === "text" || entry.overlayExtension === "text-editor") {
    return false;
  }
  if (spec.textEditable) return false;
  if (entry.creationMode === "pointer-continuous" && !spec.freehand) return false;
  if (entry.creationMode === "click-freeform" && !spec.variableLength) return false;
  return true;
}

/**
 * Package eligibility is deliberately conservative. Data-driven drawings,
 * interval-filtered drawings, and shapes with incomplete anchor geometry stay
 * on the MarketLens renderer so no host behavior or metadata is silently lost.
 */
export function isDeepentropyDrawing(drawing: Drawing): boolean {
  const kind = deepentropyKindForTool(drawing.tool);
  if (!kind || !deepentropySupportsTool(drawing.tool) || drawing.visible === false || drawing.intervalVisibility) return false;
  if (drawing.dataSnapshot || drawing.content || drawing.gann) return false;
  // These MarketLens properties affect rendering or placement but do not have
  // a lossless lightweight-charts-drawing style equivalent yet. Keep such
  // drawings on the original renderer instead of dropping visible behavior.
  if (
    drawing.lineStats?.length ||
    drawing.fibLevels?.length ||
    drawing.channelLevels?.length ||
    drawing.showTimeLabel ||
    drawing.alwaysShowLineStats ||
    drawing.fibTrendLine ||
    drawing.fibTrendLineColor ||
    drawing.fibLevelsLine ||
    drawing.fibLevelLineColor ||
    drawing.fibUseOneColor ||
    drawing.fibBackground ||
    drawing.fibReverse ||
    drawing.fibShowPrices ||
    drawing.fibShowLevels ||
    drawing.fibLevelsFormat ||
    drawing.fibLabelsHAlign ||
    drawing.fibLabelsVAlign ||
    drawing.fibShowText ||
    drawing.fibTextHAlign ||
    drawing.fibTextVAlign ||
    drawing.fibLogScale ||
    drawing.fibFullCircles !== undefined ||
    drawing.fibGrid !== undefined ||
    drawing.bold ||
    drawing.italic ||
    drawing.textBackground ||
    drawing.textBorder ||
    drawing.textWrap ||
    drawing.showMiddleLine
  ) return false;
  if (!validGeometry(kind, drawing.points)) return false;
  return drawing.points.every(
    (point) => Number.isFinite(point.time) && Number.isFinite(point.price),
  );
}

export function toDeepentropyDrawing(drawing: Drawing): DeepentropyDrawing | null {
  const kind = deepentropyKindForTool(drawing.tool);
  if (!kind || !isDeepentropyDrawing(drawing)) return null;
  const opacity = typeof drawing.opacity === "number"
    ? Math.max(0, Math.min(1, drawing.opacity))
    : undefined;
  const style: LibraryStyle & { text?: string } = {
    ...factoryStyleFor(kind),
    color: drawing.color,
    width: drawing.lineWidth,
    lineStyle: drawing.lineStyle ?? "solid",
    ...(drawing.fillColor ? { backgroundColor: drawing.fillColor } : {}),
    ...(drawing.tool !== "channel" || drawing.channelBackground === undefined
      ? {}
      : { fillBackground: drawing.channelBackground }),
    ...(drawing.showMidpoint === undefined ? {} : { showMiddlePoint: drawing.showMidpoint }),
    ...(drawing.showStats === undefined ? {} : { showStats: drawing.showStats }),
    ...(drawing.showPriceLabels === undefined ? {} : { showPriceLabels: drawing.showPriceLabels }),
    ...(opacity === undefined ? {} : { transparency: Math.round((1 - opacity) * 100) }),
    ...(drawing.textColor ? { textColor: drawing.textColor } : {}),
    ...(drawing.fontSize === undefined ? {} : { fontSize: drawing.fontSize }),
    // TV label alignment/font fields share the package's property names.
    ...(drawing.textHAlign === undefined ? {} : { horzLabelsAlign: drawing.textHAlign }),
    ...(drawing.textVAlign === undefined ? {} : { vertLabelsAlign: drawing.textVAlign }),
    ...(drawing.text ? { text: drawing.text } : {}),
    ...(drawing.lineStart === "arrow" ? { leftEnd: 1 } : {}),
    ...(drawing.lineEnd === "arrow" ? { rightEnd: 1 } : {}),
    ...(drawing.extend === "left" || drawing.extend === "both" ? { extendLeft: true } : {}),
    ...(drawing.extend === "right" || drawing.extend === "both" ? { extendRight: true } : {}),
  };
  return {
    id: drawing.id,
    kind,
    points: drawing.points.map((point) => ({ time: point.time, price: point.price })),
    style,
    locked: drawing.locked ?? false,
    hidden: drawing.visible === false,
    ...(drawing.name ? { name: drawing.name } : {}),
    ...(drawing.text ? { text: drawing.text } : {}),
  } as DeepentropyDrawing;
}

export function fromDeepentropyDrawing(
  drawing: DeepentropyDrawing,
  source?: Drawing,
): Drawing {
  const tool = source?.tool ?? KIND_TO_TOOL.get(drawing.kind as DrawingKind);
  if (!tool) throw new Error(`Unsupported lightweight-charts-drawing kind: ${drawing.kind}`);
  const style = drawing.style ?? {};
  const factoryStyle = factoryStyleFor(drawing.kind as DrawingKind);
  const opacity = typeof style.transparency === "number"
    ? 1 - Math.max(0, Math.min(100, style.transparency)) / 100
    : source?.opacity;
  // Style values that merely mirror the package's factory defaults must not be
  // written back onto a legacy drawing: that would turn "no explicit setting"
  // into a persisted value and change how the legacy renderer treats it. Write
  // them only when the source already owned the field (so a package edit can
  // update it) or when the package value actually differs from its factory.
  const carryFontSize = typeof style.fontSize === "number" &&
    (source?.fontSize !== undefined || style.fontSize !== factoryStyle.fontSize);
  const carryHAlign = style.horzLabelsAlign !== undefined &&
    (source?.textHAlign !== undefined || style.horzLabelsAlign !== factoryStyle.horzLabelsAlign);
  const carryVAlign = style.vertLabelsAlign !== undefined &&
    (source?.textVAlign !== undefined || style.vertLabelsAlign !== factoryStyle.vertLabelsAlign);
  return {
    ...(source ?? {} as Drawing),
    id: drawing.id,
    tool,
    color: style.color ?? source?.color ?? "#2962ff",
    lineWidth: style.width ?? source?.lineWidth ?? 1,
    lineStyle: style.lineStyle ?? source?.lineStyle ?? "solid",
    points: drawing.points.map((point) => ({ time: Number(point.time), price: point.price })),
    visible: !(drawing.hidden ?? false),
    locked: drawing.locked ?? false,
    ...(style.backgroundColor && style.fillBackground !== false
      ? { fillColor: style.backgroundColor }
      : {}),
    ...(tool === "channel" && typeof style.fillBackground === "boolean"
      ? { channelBackground: style.fillBackground }
      : {}),
    ...(typeof style.showMiddlePoint === "boolean" ? { showMidpoint: style.showMiddlePoint } : {}),
    ...(typeof style.showStats === "boolean" ? { showStats: style.showStats } : {}),
    ...(typeof style.showPriceLabels === "boolean" ? { showPriceLabels: style.showPriceLabels } : {}),
    ...(opacity === undefined ? {} : { opacity }),
    ...(style.textColor ? { textColor: style.textColor } : {}),
    ...(carryFontSize ? { fontSize: style.fontSize } : {}),
    ...(carryHAlign ? { textHAlign: style.horzLabelsAlign } : {}),
    ...(carryVAlign ? { textVAlign: style.vertLabelsAlign } : {}),
    ...((drawing.text ?? style.text) ? { text: drawing.text ?? style.text } : {}),
    ...(drawing.name ? { name: drawing.name } : {}),
    ...(typeof style.leftEnd === "number" ? { lineStart: style.leftEnd === 1 ? "arrow" : "normal" } : {}),
    ...(typeof style.rightEnd === "number" ? { lineEnd: style.rightEnd === 1 ? "arrow" : "normal" } : {}),
    ...(style.extendLeft || style.extendRight
      ? { extend: style.extendLeft && style.extendRight ? "both" : style.extendLeft ? "left" : "right" }
      : {}),
  } as Drawing;
}
