import type { Drawing, LineStat } from "../../../../types/drawing";
import { resolveGannConfig } from "../../../../types/gann";
import { resolveVolumeProfileConfig } from "../../../../types/volumeProfile";
import { normalizeDrawingMetadata } from "./drawingCodecMetadata";
import { normalizeToolSettings } from "./drawingCodecToolNormalization";
import { finite, type ValidatedDrawingPayload } from "./drawingCodecValidation";

const LINE_STAT_IDS = new Set<LineStat>([
  "priceRange",
  "percentChange",
  "pips",
  "barsRange",
  "dateTimeRange",
  "volume",
  "distance",
  "angle",
]);

function normalizedLineStats(value: unknown): LineStat[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const result = [...new Set(
    value.filter((item): item is LineStat =>
      typeof item === "string" && LINE_STAT_IDS.has(item as LineStat),
    ),
  )];
  return result;
}

/** Supported visual anchor radius range, in CSS pixels. */
export const MIN_ANCHOR_RADIUS = 1;
export const MAX_ANCHOR_RADIUS = 10;

/**
 * Normalize a persisted anchor radius. Missing or non-finite values stay
 * undefined so the renderer keeps its 6px default; finite values are clamped
 * into the supported 1–10 range instead of quarantining the drawing.
 */
function normalizedAnchorRadius(value: unknown): number | undefined {
  if (!finite(value)) return undefined;
  return Math.max(MIN_ANCHOR_RADIUS, Math.min(MAX_ANCHOR_RADIUS, value));
}

const ANCHOR_RADIUS_FIELDS = ["endpointRadius", "midpointRadius"] as const;

/**
 * Shared guard for every boundary a radius can cross (drawing decode, template
 * decode/apply, tool-default decode): drop invalid values, clamp finite ones.
 * Mutates and returns the record so callers can reuse their local objects.
 */
export function normalizedAnchorRadiusFields<T>(record: T): T {
  const fields = record as Record<string, unknown>;
  for (const key of ANCHOR_RADIUS_FIELDS) {
    if (fields[key] === undefined) continue;
    const normalized = normalizedAnchorRadius(fields[key]);
    if (normalized === undefined) delete fields[key];
    else fields[key] = normalized;
  }
  return record;
}

function createBaseDrawing(payload: ValidatedDrawingPayload, currentSchemaVersion: number) {
  const { value, tool, points, metadata } = payload;
  const drawing = {
    ...value,
    schemaVersion: currentSchemaVersion,
    id: payload.id,
    tool,
    color: typeof value.color === "string" ? value.color : "#2962ff",
    lineWidth:
      finite(value.lineWidth) && value.lineWidth > 0
        ? value.lineWidth
        : metadata.defaultProperties.lineWidth,
    points,
  } as Drawing;
  return drawing;
}

function normalizeCoreFields(drawing: Drawing, value: Record<string, unknown>) {
  if (!finite(value.updatedAt) || value.updatedAt <= 0) delete drawing.updatedAt;
  const lineStats = normalizedLineStats(value.lineStats);
  if (lineStats) drawing.lineStats = lineStats;
  else if (
    value.showStats === true &&
    (drawing.tool === "dateRange" || drawing.tool === "datePriceRange")
  ) {
    // These tools use their tool-specific default stats when legacy payloads
    // only carry the old visibility boolean; the price/percent pair belongs
    // to older line measurements and would filter to an empty date-range list.
    delete drawing.lineStats;
    drawing.alwaysShowLineStats = true;
  }
  else if (value.showStats === true) {
    // Compatibility with the audit-slice combined delta/percent chip.
    drawing.lineStats = ["priceRange", "percentChange"];
    drawing.alwaysShowLineStats = true;
  } else delete drawing.lineStats;
  if (["left", "center", "right", "auto"].includes(String(value.lineStatsPosition))) {
    drawing.lineStatsPosition = value.lineStatsPosition as Drawing["lineStatsPosition"];
  } else delete drawing.lineStatsPosition;
  if (typeof value.alwaysShowLineStats === "boolean") {
    drawing.alwaysShowLineStats = value.alwaysShowLineStats;
  } else if (value.showStats !== true) delete drawing.alwaysShowLineStats;
}

function normalizeMeasurementStyle(drawing: Drawing, value: Record<string, unknown>) {
  const isMeasurementRange = ["priceRange", "dateRange", "datePriceRange"].includes(drawing.tool);
  if (isMeasurementRange) {
    const validColor = (color: unknown, fallback: string) =>
      typeof color === "string" && color.length > 0 && color.length <= 64 ? color : fallback;
    const boundedRatio = (ratio: unknown, fallback: number) =>
      finite(ratio) ? Math.max(0, Math.min(1, ratio)) : fallback;
    drawing.statsLabelTextColor = validColor(value.statsLabelTextColor, "#ffffff");
    drawing.statsLabelOpacity = boundedRatio(value.statsLabelOpacity, 1);
    drawing.statsLabelFontSize = finite(value.statsLabelFontSize)
      ? Math.max(8, Math.min(72, value.statsLabelFontSize))
      : 11;
    drawing.statsLabelBackground = typeof value.statsLabelBackground === "boolean"
      ? value.statsLabelBackground
      : true;
    drawing.statsLabelBackgroundColor = validColor(value.statsLabelBackgroundColor, drawing.color);
    drawing.statsLabelBackgroundOpacity = boundedRatio(value.statsLabelBackgroundOpacity, 0.9);
  } else {
    delete drawing.statsLabelTextColor;
    delete drawing.statsLabelOpacity;
    delete drawing.statsLabelFontSize;
    delete drawing.statsLabelBackground;
    delete drawing.statsLabelBackgroundColor;
    delete drawing.statsLabelBackgroundOpacity;
  }
}

function normalizeAnchorAndGann(drawing: Drawing, value: Record<string, unknown>, metadata: ValidatedDrawingPayload["metadata"]) {
  // Anchor radii are visual-only style fields: clamp finite values, and drop
  // invalid ones so the renderer falls back to its 6px default.
  normalizedAnchorRadiusFields(drawing);
  if (metadata.gannFamily && value.gann !== undefined) {
    drawing.gann = resolveGannConfig(value.gann, metadata.gannFamily);
  } else if (!metadata.gannFamily) {
    delete drawing.gann;
  }
}

export function normalizeDrawingPayload(
  payload: ValidatedDrawingPayload,
  currentSchemaVersion: number,
): Drawing {
  const { value, metadata } = payload;
  const drawing = createBaseDrawing(payload, currentSchemaVersion);
  normalizeCoreFields(drawing, value);
  normalizeMeasurementStyle(drawing, value);
  normalizeAnchorAndGann(drawing, value, metadata);
  normalizeDrawingMetadata(drawing, value);
  normalizeToolSettings(drawing, value, metadata);
  if (metadata.dataSnapshotDetail === "volume-profile") {
    Object.assign(drawing, resolveVolumeProfileConfig(value));
  }
  delete drawing._dragging;
  return drawing;
}
