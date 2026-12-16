import type { Drawing } from "../../../../types/drawing";
import { sanitizeDrawingDataSamples } from "../data/drawingDataSamples";
import { normalizeDrawingIntervalVisibility } from "../visibility/drawingIntervalVisibility";
import { normalizeDrawingSyncMode } from "./drawingSyncScope";
import { isRecord } from "../../../../utils/isRecord";
import { finite } from "./drawingCodecValidation";

const MAX_OBJECT_NAME_LENGTH = 120;
const MAX_DATA_SAMPLES = 1000;
const MAX_CONTENT_TEXT = 200;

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

export function normalizeDrawingMetadata(drawing: Drawing, value: Record<string, unknown>) {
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
}
