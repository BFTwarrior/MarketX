import type { Drawing, DrawingTemplate, LineStat, Point } from "@/types";
import { resolveGannConfig } from "../../../../types/gann";
import { REGRESSION_TREND_SOURCES, resolveRegressionTrendConfig } from "../../../../types/regressionTrend";
import { resolveVolumeProfileConfig } from "../../../../types/volumeProfile";
import { sanitizeDrawingDataSamples } from "../data/drawingDataSamples";
import { normalizeDrawingIntervalVisibility } from "../visibility/drawingIntervalVisibility";
import { normalizeDrawingSyncMode } from "./drawingSyncScope";
// Relative import: this codec is loaded by the Node contract suite, which has no
// bundler-only path alias.
import { isRecord } from "../../../../utils/isRecord";
import {
  DRAWING_TOOLS,
  getDrawingToolManifestEntry,
  type DrawingTool,
} from "../../../../types/drawingToolManifest";

export const CURRENT_DRAWING_SCHEMA_VERSION = 1;

export type DrawingDecodeIssueCode =
  | "not-object"
  | "unsupported-version"
  | "unknown-tool"
  | "invalid-id"
  | "invalid-points"
  | "invalid-style";

export interface DrawingDecodeIssue {
  code: DrawingDecodeIssueCode;
  message: string;
  tool?: string;
  schemaVersion?: number;
}

export interface DrawingDecodeResult {
  drawing: Drawing | null;
  issue?: DrawingDecodeIssue;
  /** Original value is retained in memory for quarantine persistence. */
  quarantined?: unknown;
  migrated: boolean;
}

export interface DrawingListDecodeResult {
  drawings: Drawing[];
  quarantined: Array<{ value: unknown; issue: DrawingDecodeIssue }>;
  migrated: number;
}

const MAX_OBJECT_NAME_LENGTH = 120;
const MAX_DATA_SAMPLES = 1000;
const MAX_CONTENT_TEXT = 200;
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

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizedName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const name = value.trim().slice(0, MAX_OBJECT_NAME_LENGTH);
  return name || undefined;
}

function normalizedGroup(value: unknown): Drawing["group"] {
  if (!isRecord(value) || typeof value.id !== "string") return undefined;
  const id = value.id.trim().slice(0, MAX_OBJECT_NAME_LENGTH);
  if (!id) return undefined;
  return { id, name: normalizedName(value.name) ?? "Group" };
}

function normalizedSync(value: unknown): Drawing["sync"] {
  if (!isRecord(value) || typeof value.symbol !== "string") return undefined;
  const symbol = value.symbol.trim().slice(0, MAX_OBJECT_NAME_LENGTH);
  if (!symbol) return undefined;
  const mode = normalizeDrawingSyncMode(value.mode);
  if (mode === "global") return { mode, symbol };
  if (typeof value.layoutId !== "string" || !value.layoutId.trim()) return undefined;
  const layoutId = value.layoutId.trim().slice(0, MAX_OBJECT_NAME_LENGTH);
  if (mode === "layout-symbol") return { mode, symbol, layoutId };
  if (typeof value.chartId !== "string" || !value.chartId.trim()) return undefined;
  return {
    mode,
    symbol,
    layoutId,
    chartId: value.chartId.trim().slice(0, MAX_OBJECT_NAME_LENGTH),
  };
}

function normalizedExecution(value: unknown): Drawing["execution"] {
  if (
    !isRecord(value) ||
    typeof value.accountId !== "string" ||
    typeof value.clientCommandId !== "string" ||
    !["submitting", "pending", "running", "closed", "rejected"].includes(
      String(value.status),
    ) ||
    !finite(value.updatedAt)
  ) {
    return undefined;
  }
  const accountId = value.accountId.trim().slice(0, 96);
  const clientCommandId = value.clientCommandId.trim().slice(0, 128);
  if (!accountId || !clientCommandId) return undefined;
  const brokerOrderId =
    typeof value.brokerOrderId === "string"
      ? value.brokerOrderId.trim().slice(0, 128)
      : "";
  const brokerPositionId =
    typeof value.brokerPositionId === "string"
      ? value.brokerPositionId.trim().slice(0, 128)
      : "";
  return {
    accountId,
    clientCommandId,
    status: value.status as NonNullable<Drawing["execution"]>["status"],
    updatedAt: Math.max(0, value.updatedAt),
    ...(brokerOrderId ? { brokerOrderId } : {}),
    ...(brokerPositionId ? { brokerPositionId } : {}),
  };
}

function normalizedDataSnapshot(value: unknown): Drawing["dataSnapshot"] {
  if (!isRecord(value) || value.version !== 1 || typeof value.symbol !== "string" || !finite(value.capturedAt) || !Array.isArray(value.samples)) return undefined;
  const samples = sanitizeDrawingDataSamples(value.samples, MAX_DATA_SAMPLES);
  if (samples.length === 0) return undefined;
  return {
    version: 1,
    symbol: value.symbol.trim().slice(0, MAX_OBJECT_NAME_LENGTH),
    capturedAt: value.capturedAt,
    ...(finite(value.tickSize) && value.tickSize > 0 ? { tickSize: value.tickSize } : {}),
    samples,
  };
}

function safeContentUrl(value: unknown, kind: "image" | "social"): string | undefined {
  if (typeof value !== "string") return undefined;
  const source = value.trim();
  if (kind === "image" && /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(source) && source.length <= 2_800_000) return source;
  if (source.length > 2048) return undefined;
  try {
    const url = new URL(source);
    if (url.protocol !== "https:") return undefined;
    if (kind === "social" && !["x.com", "twitter.com", "tradingview.com", "www.tradingview.com"].includes(url.hostname.toLowerCase())) return undefined;
    return url.toString();
  } catch { return undefined; }
}

function normalizedContent(value: unknown): Drawing["content"] {
  if (!isRecord(value) || !["table", "image", "social"].includes(String(value.kind))) return undefined;
  const kind = value.kind as "table" | "image" | "social";
  if (kind === "table") {
    if (!Array.isArray(value.cells)) return { kind, cells: [["Header", "Value"]] };
    const cells = value.cells.slice(0, 20).map((row) => Array.isArray(row) ? row.slice(0, 12).map((cell) => String(cell).slice(0, MAX_CONTENT_TEXT)) : []);
    return { kind, cells: cells.filter((row) => row.length > 0) };
  }
  const sourceUrl = safeContentUrl(value.sourceUrl, kind);
  return { kind, ...(sourceUrl ? { sourceUrl } : {}), ...(typeof value.alt === "string" ? { alt: value.alt.trim().slice(0, MAX_CONTENT_TEXT) } : {}) };
}

function decodePoints(value: unknown): Point[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const points: Point[] = [];
  for (const point of value) {
    if (!isRecord(point) || !finite(point.time) || !finite(point.price)) {
      return null;
    }
    points.push({
      time: point.time,
      price: point.price,
      ...(finite(point.pressure)
        ? { pressure: Math.max(0, Math.min(1, point.pressure)) }
        : {}),
    });
  }
  return points;
}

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

function persistentTool(value: unknown): value is DrawingTool {
  return (
    typeof value === "string" &&
    (DRAWING_TOOLS as readonly string[]).includes(value) &&
    getDrawingToolManifestEntry(value as DrawingTool).persistent
  );
}

function issue(
  value: unknown,
  code: DrawingDecodeIssueCode,
  message: string,
  details: Partial<DrawingDecodeIssue> = {},
): DrawingDecodeResult {
  return {
    drawing: null,
    issue: { code, message, ...details },
    quarantined: value,
    migrated: false,
  };
}

/** Decode current versioned flat payloads and historical unversioned payloads. */
export function decodeDrawing(value: unknown): DrawingDecodeResult {
  if (!isRecord(value)) return issue(value, "not-object", "Drawing must be an object");
  const version = value.schemaVersion;
  if (
    version !== undefined &&
    (!Number.isInteger(version) || Number(version) < 0 || Number(version) > CURRENT_DRAWING_SCHEMA_VERSION)
  ) {
    return issue(value, "unsupported-version", "Drawing schema version is not supported", {
      schemaVersion: typeof version === "number" ? version : undefined,
    });
  }
  if (!persistentTool(value.tool)) {
    return issue(value, "unknown-tool", "Drawing tool is unknown or non-persistent", {
      tool: typeof value.tool === "string" ? value.tool : undefined,
      schemaVersion: typeof version === "number" ? version : undefined,
    });
  }
  if (typeof value.id !== "string" || value.id.trim() === "") {
    return issue(value, "invalid-id", "Drawing id is required", { tool: value.tool });
  }
  const points = decodePoints(value.points);
  const metadata = getDrawingToolManifestEntry(value.tool);
  if (
    !points ||
    points.length < metadata.minPoints ||
    (metadata.maxPoints !== undefined && points.length > metadata.maxPoints)
  ) {
    return issue(value, "invalid-points", "Drawing points must contain finite coordinates", {
      tool: value.tool,
    });
  }
  if (
    value.color !== undefined && typeof value.color !== "string" ||
    value.lineWidth !== undefined && (!finite(value.lineWidth) || value.lineWidth <= 0)
  ) {
    return issue(value, "invalid-style", "Drawing style fields are invalid", { tool: value.tool });
  }

  const drawing = {
    ...value,
    schemaVersion: CURRENT_DRAWING_SCHEMA_VERSION,
    id: value.id.trim(),
    tool: value.tool,
    color: typeof value.color === "string" ? value.color : "#2962ff",
    lineWidth:
      finite(value.lineWidth) && value.lineWidth > 0
        ? value.lineWidth
        : metadata.defaultProperties.lineWidth,
    points,
  } as Drawing;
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
  // Anchor radii are visual-only style fields: clamp finite values, and drop
  // invalid ones so the renderer falls back to its 6px default.
  normalizedAnchorRadiusFields(drawing);
  if (metadata.gannFamily && value.gann !== undefined) {
    drawing.gann = resolveGannConfig(value.gann, metadata.gannFamily);
  } else if (!metadata.gannFamily) {
    delete drawing.gann;
  }
  const intervalVisibility = normalizeDrawingIntervalVisibility(value.intervalVisibility);
  if (intervalVisibility) drawing.intervalVisibility = intervalVisibility;
  else delete drawing.intervalVisibility;
  const name = normalizedName(value.name);
  if (name) drawing.name = name;
  else delete drawing.name;
  const group = normalizedGroup(value.group);
  if (group) drawing.group = group;
  else delete drawing.group;
  const sync = normalizedSync(value.sync);
  if (sync) drawing.sync = sync;
  else delete drawing.sync;
  const execution = normalizedExecution(value.execution);
  if (execution) drawing.execution = execution;
  else delete drawing.execution;
  const dataSnapshot = normalizedDataSnapshot(value.dataSnapshot);
  if (dataSnapshot) drawing.dataSnapshot = dataSnapshot;
  else delete drawing.dataSnapshot;
  const content = normalizedContent(value.content);
  if (content) drawing.content = content;
  else delete drawing.content;
  if (drawing.tool === "forecast") {
    // Position Forecast is a source/target line; older MarketLens payloads
    // stored an extra spread anchor from the former triangular projection.
    drawing.points = drawing.points.slice(0, 2);
    const normalizedDrawing = drawing as unknown as Record<string, unknown>;
    delete normalizedDrawing.forecastIntermediateTextColor;
    delete normalizedDrawing.forecastIntermediateBackgroundColor;
    const forecastColorFields = [
      "forecastSourceTextColor", "forecastSourceBackgroundColor", "forecastSourceBorderColor",
      "forecastTargetTextColor", "forecastTargetBackgroundColor", "forecastTargetBorderColor",
      "forecastSuccessTextColor", "forecastFailureTextColor",
      "forecastSuccessBackgroundColor", "forecastFailureBackgroundColor",
    ] as const;
    for (const field of forecastColorFields) {
      const color = value[field];
      const fallback = metadata.defaultProperties[field];
      drawing[field] = typeof color === "string" && color.length <= 64
        ? color
        : typeof fallback === "string" ? fallback : "#2962FF";
    }
    const transparency = value.forecastTransparency;
    drawing.forecastTransparency = finite(transparency)
      ? Math.max(0, Math.min(100, transparency))
      : 10;
    drawing.opacity = finite(value.opacity)
      ? Math.max(0, Math.min(1, value.opacity))
      : 1;
  } else {
    delete drawing.forecastSourceTextColor;
    delete drawing.forecastSourceBackgroundColor;
    delete drawing.forecastSourceBorderColor;
    delete drawing.forecastTargetTextColor;
    delete drawing.forecastTargetBackgroundColor;
    delete drawing.forecastTargetBorderColor;
    delete drawing.forecastSuccessTextColor;
    delete drawing.forecastFailureTextColor;
    delete drawing.forecastSuccessBackgroundColor;
    delete drawing.forecastFailureBackgroundColor;
    delete drawing.forecastTransparency;
  }
  if (drawing.tool === "regressionTrend") {
    Object.assign(drawing, resolveRegressionTrendConfig(value));
  }
  if (drawing.tool === "long" || drawing.tool === "short") {
    drawing.showPriceLabels = typeof value.showPriceLabels === "boolean"
      ? value.showPriceLabels
      : true;
  }
  if (drawing.tool === "anchoredVWAP") {
    const source = value.anchoredVwapSource;
    drawing.anchoredVwapSource = typeof source === "string" && REGRESSION_TREND_SOURCES.includes(
      source as (typeof REGRESSION_TREND_SOURCES)[number],
    ) ? source as Drawing["anchoredVwapSource"] : "hlc3";
    drawing.anchoredVwapCalculateBands = typeof value.anchoredVwapCalculateBands === "boolean"
      ? value.anchoredVwapCalculateBands
      : true;
    drawing.anchoredVwapBandMultiplier = finite(value.anchoredVwapBandMultiplier)
      ? Math.max(0, Math.min(100, value.anchoredVwapBandMultiplier))
      : 1;
    drawing.showPriceLabels = typeof value.showPriceLabels === "boolean"
      ? value.showPriceLabels
      : false;
  } else {
    delete drawing.anchoredVwapSource;
    delete drawing.anchoredVwapCalculateBands;
    delete drawing.anchoredVwapBandMultiplier;
  }
  if (drawing.tool === "barsPattern") {
    drawing.barsPatternMode = [0, 1, 2, 3, 4, 5, 6].includes(Number(value.barsPatternMode))
      ? Number(value.barsPatternMode) as NonNullable<Drawing["barsPatternMode"]>
      : 0;
    drawing.barsPatternMirrored = value.barsPatternMirrored === true;
    drawing.barsPatternFlipped = value.barsPatternFlipped === true;
    drawing.opacity = finite(value.opacity)
      ? Math.max(0, Math.min(1, value.opacity))
      : 1;
  } else {
    delete drawing.barsPatternMode;
    delete drawing.barsPatternMirrored;
    delete drawing.barsPatternFlipped;
  }
  if (drawing.tool === "ghostFeed") {
    drawing.ghostFeedAverageHL = finite(value.ghostFeedAverageHL)
      ? Math.max(0, Math.min(100_000, value.ghostFeedAverageHL))
      : 20;
    drawing.ghostFeedVariance = finite(value.ghostFeedVariance)
      ? Math.max(0, Math.min(100_000, value.ghostFeedVariance))
      : 50;
    const ghostColors = [
      ["ghostFeedUpColor", "#ACE5DC"],
      ["ghostFeedDownColor", "#FAA1A4"],
      ["ghostFeedBorderUpColor", "#089981"],
      ["ghostFeedBorderDownColor", "#F23645"],
      ["ghostFeedWickColor", "#808080"],
    ] as const;
    for (const [field, fallback] of ghostColors) {
      const color = value[field];
      drawing[field] = typeof color === "string" && color.length > 0 && color.length <= 64
        ? color
        : fallback;
    }
    drawing.ghostFeedDrawBorder = typeof value.ghostFeedDrawBorder === "boolean"
      ? value.ghostFeedDrawBorder
      : true;
    drawing.ghostFeedDrawWick = typeof value.ghostFeedDrawWick === "boolean"
      ? value.ghostFeedDrawWick
      : true;
    drawing.ghostFeedTransparency = finite(value.ghostFeedTransparency)
      ? Math.max(0, Math.min(100, value.ghostFeedTransparency))
      : 50;
  } else {
    delete drawing.ghostFeedAverageHL;
    delete drawing.ghostFeedVariance;
    delete drawing.ghostFeedUpColor;
    delete drawing.ghostFeedDownColor;
    delete drawing.ghostFeedBorderUpColor;
    delete drawing.ghostFeedBorderDownColor;
    delete drawing.ghostFeedWickColor;
    delete drawing.ghostFeedDrawBorder;
    delete drawing.ghostFeedDrawWick;
    delete drawing.ghostFeedTransparency;
  }
  if (metadata.dataSnapshotDetail === "volume-profile") {
    Object.assign(drawing, resolveVolumeProfileConfig(value));
  }
  delete drawing._dragging;
  return {
    drawing,
    migrated: version !== CURRENT_DRAWING_SCHEMA_VERSION,
  };
}

export function decodeDrawingList(value: unknown): DrawingListDecodeResult {
  const result: DrawingListDecodeResult = { drawings: [], quarantined: [], migrated: 0 };
  if (!Array.isArray(value)) {
    result.quarantined.push({
      value,
      issue: { code: "not-object", message: "Drawing collection must be an array" },
    });
    return result;
  }
  for (const candidate of value) {
    const decoded = decodeDrawing(candidate);
    if (decoded.drawing) {
      result.drawings.push(decoded.drawing);
      if (decoded.migrated) result.migrated++;
    } else if (decoded.issue) {
      result.quarantined.push({ value: candidate, issue: decoded.issue });
    }
  }
  return result;
}

/** Encode only persistable fields; render/session transients never cross a boundary. */
export function encodeDrawing(drawing: Drawing): Drawing {
  const decoded = decodeDrawing({
    ...drawing,
    schemaVersion: CURRENT_DRAWING_SCHEMA_VERSION,
    _dragging: undefined,
  });
  if (!decoded.drawing) {
    throw new Error(decoded.issue?.message ?? "Drawing cannot be encoded");
  }
  const encoded = structuredClone(decoded.drawing);
  delete encoded._dragging;
  return encoded;
}

export function encodeDrawingList(drawings: readonly Drawing[]): Drawing[] {
  return drawings.map(encodeDrawing);
}

const TEMPLATE_FAMILIES = new Set<DrawingTemplate["family"]>(["line", "shape", "text"]);

export function decodeDrawingTemplateList(value: unknown): DrawingTemplate[] {
  if (!Array.isArray(value)) return [];
  const templates: DrawingTemplate[] = [];
  for (const candidate of value) {
    if (!isRecord(candidate)) continue;
    if (
      typeof candidate.name !== "string" ||
      candidate.name.trim() === "" ||
      !TEMPLATE_FAMILIES.has(candidate.family as DrawingTemplate["family"]) ||
      typeof candidate.color !== "string"
    ) {
      continue;
    }
    templates.push(normalizedAnchorRadiusFields({
      ...(candidate as unknown as DrawingTemplate),
      name: candidate.name.trim(),
    }));
  }
  return templates;
}
