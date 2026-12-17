/**
 * Pure derivation for the floating drawing toolbar: which drawing the toolbar
 * acts on, which controls it may show, and the shared values it displays.
 *
 * Every expression below is moved verbatim from DrawingSettingsToolbar.tsx.
 * The fallback chain, the feature switches and the shared-value reductions are
 * behaviour, not style: keep the evaluation order and the `??` ladders intact.
 */
import { type Drawing, type LineStyle } from "@/types";
import type { DrawingTemplate } from "@/types/drawing";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import { getDrawingSettingsSchema } from "../settings/drawingSettingsSchema";
import { drawingAlertTargets } from "../alerts/drawingAlertCapabilities";
import type { DrawingBulkScope } from "../bulk/drawingBulkOperations";
import { DRAWING_TOOLBAR_LINE_STYLES } from "./drawingToolbarConstants";
import { isPitchforkTool } from "../tools/pitchforkVariants";

/** First value shared by every entry, or undefined when they disagree. */
export function commonValue<T>(values: readonly T[]): T | undefined {
  if (values.length === 0) return undefined;
  return values.every((value) => Object.is(value, values[0])) ? values[0] : undefined;
}

/**
 * Stable identity of a multi-selection, for effect dependencies. Computed even
 * when no drawing resolves, so the value keeps the same meaning as before the
 * derivation moved out of the component.
 */
export function drawingToolbarSelectionKey(
  selectedIds: ReadonlySet<string>,
): string {
  return [...selectedIds].sort().join("|");
}

export interface DrawingToolbarSelectionInput {
  drawings: readonly Drawing[];
  selectedId: string | null;
  selectedIds: ReadonlySet<string>;
  hoveredDrawingId?: string | null;
  templates: readonly DrawingTemplate[];
}

export interface DrawingToolbarTarget {
  drawing: Drawing;
  selectedDrawings: Drawing[];
  multipleSelected: boolean;
  selectionKey: string;
  settings: ReturnType<typeof getDrawingSettingsSchema>;
  actionScope: DrawingBulkScope;
  actionTargets: Drawing[];
  targetSettings: ReturnType<typeof getDrawingSettingsSchema>[];
  showLine: boolean;
  isTextTool: boolean;
  isFibTool: boolean;
  isFreehandTool: boolean;
  showFill: boolean;
  showStyle: boolean;
  showTextColor: boolean;
  sharedColor: string | undefined;
  sharedTextColor: string | undefined;
  fillTargets: Drawing[];
  fillColors: (string | undefined)[];
  sharedFillColor: string | undefined;
  mixedFillColors: boolean;
  fillOpacities: number[];
  sharedFillOpacity: number | undefined;
  allLocked: boolean;
  alertManifest: ReturnType<typeof getDrawingToolManifestEntry>;
  alertCapable: boolean;
  canAlert: boolean;
  hasAlertTargets: boolean;
  family: string;
  familyTemplates: DrawingTemplate[];
  width: number;
  lineStyle: LineStyle;
  activeStyle: (typeof DRAWING_TOOLBAR_LINE_STYLES)[number];
  hidden: boolean;
}

function resolveDrawingTargets(input: DrawingToolbarSelectionInput) {
  const { drawings, selectedId, selectedIds, hoveredDrawingId } = input;
  const selectedDrawings = drawings.filter((item) => selectedIds.has(item.id));
  const drawing = drawings.find((item) => item.id === selectedId)
    ?? selectedDrawings[0]
    ?? drawings.find((item) => item.id === hoveredDrawingId)
    ?? null;
  return {
    selectedDrawings,
    drawing,
    multipleSelected: selectedDrawings.length > 1,
    selectionKey: drawingToolbarSelectionKey(selectedIds),
  };
}

/** Resolves the toolbar's target; `null` when nothing is selected or hovered. */
export function resolveDrawingToolbarTarget(
  input: DrawingToolbarSelectionInput,
): DrawingToolbarTarget | null {
  const { templates } = input;
  const { selectedDrawings, drawing, multipleSelected, selectionKey } =
    resolveDrawingTargets(input);
  if (!drawing) return null;

  const settings = getDrawingSettingsSchema(drawing.tool);
  const actionScope: DrawingBulkScope = multipleSelected
    ? { kind: "selected" } as const
    : { kind: "object", drawingId: drawing.id } as const;
  const actionTargets = multipleSelected ? selectedDrawings : [drawing];
  const targetSettings = actionTargets.map((item) =>
    getDrawingSettingsSchema(item.tool));
  const alertManifest = getDrawingToolManifestEntry(drawing.tool);
  const isFibonacciFamily = alertManifest.group === "fibonacci";
  const showLine =
    !multipleSelected &&
    settings.hasFeature("line") &&
    drawing.tool !== "fibChannel";
  const isTextTool = targetSettings.every((item) => item.profile === "text");
  // TradingView omits the background button on all Fib/Gann and pitchfork tools,
  // and only renders the toolbar line-style picker for Fib Time Zone,
  // Fib Speed Resistance Fan, and Gann Box within the Fibonacci/Gann family.
  const isFibTool = settings.profile === "fib";
  const isFreehandTool = drawing.tool === "brush" || drawing.tool === "highlighter";
  const isPitchfork = isPitchforkTool(drawing.tool);
  const omitsToolbarLineStyle =
    settings.hasFeature("channel-levels") || drawing.tool === "regressionTrend";
  const fibHasToolbarStyle =
    drawing.tool === "fibTimeZone" ||
    drawing.tool === "fibSpeedFan" ||
    drawing.tool === "gannBox";
  const showFill =
    !isFibTool &&
    !isFibonacciFamily &&
    !isPitchfork &&
    targetSettings.some((item) => item.hasFeature("fill"));
  const showStyle = isFibonacciFamily
    ? !multipleSelected && fibHasToolbarStyle
    : showLine && !isFreehandTool && !omitsToolbarLineStyle;
  const showTextColor = !multipleSelected && !isTextTool &&
    settings.hasFeature("text");
  const sharedColor = commonValue(actionTargets.map((item) =>
    getDrawingSettingsSchema(item.tool).profile === "text"
      ? item.textColor ?? item.color
      : item.color));
  const sharedTextColor = commonValue(actionTargets.map((item) =>
    item.textColor ?? item.color));
  const fillTargets = actionTargets.filter((item) =>
    getDrawingSettingsSchema(item.tool).hasFeature("fill"));
  const fillColors = fillTargets.map((item) => item.fillColor);
  const sharedFillColor = commonValue(fillColors);
  const mixedFillColors = fillColors.some((value) =>
    !Object.is(value, fillColors[0]));
  const fillOpacities = fillTargets.map((item) => item.opacity ?? 0.3);
  const sharedFillOpacity = commonValue(fillOpacities);
  const allLocked = actionTargets.every((item) => item.locked === true);
  // TradingView always shows "Add alert" for alert-capable tools, except
  // Fib Channel (252px 6-button toolbar without add-alert on live TV).
  const alertCapable = Boolean(
    alertManifest.alertProjection ?? alertManifest.dynamicAlertProjection,
  );
  const canAlert =
    !multipleSelected && alertCapable && drawing.tool !== "fibChannel";
  const hasAlertTargets = !multipleSelected && drawingAlertTargets(drawing).length > 0;
  // Templates are scoped to the selected object's style family (TradingView
  // won't offer a text preset for a trendline).
  const family = settings.templateFamily;
  const familyTemplates = templates.filter((t) => t.family === family);
  const width = drawing.lineWidth ?? 2;
  const lineStyle = drawing.lineStyle ?? "solid";
  const activeStyle = DRAWING_TOOLBAR_LINE_STYLES.find((s) => s.value === lineStyle)
    ?? DRAWING_TOOLBAR_LINE_STYLES[0];
  const hidden = drawing.visible === false;

  return {
    drawing,
    selectedDrawings,
    multipleSelected,
    selectionKey,
    settings,
    actionScope,
    actionTargets,
    targetSettings,
    showLine,
    isTextTool,
    isFibTool,
    isFreehandTool,
    showFill,
    showStyle,
    showTextColor,
    sharedColor,
    sharedTextColor,
    fillTargets,
    fillColors,
    sharedFillColor,
    mixedFillColors,
    fillOpacities,
    sharedFillOpacity,
    allLocked,
    alertManifest,
    alertCapable,
    canAlert,
    hasAlertTargets,
    family,
    familyTemplates,
    width,
    lineStyle,
    activeStyle,
    hidden,
  };
}
