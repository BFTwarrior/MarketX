import type { Point } from "../../../../types/drawing";
import {
  DRAWING_TOOLS,
  getDrawingToolManifestEntry,
  type DrawingTool,
} from "../../../../types/drawingToolManifest";
import { isRecord } from "../../../../utils/isRecord";
import type { DrawingDecodeIssue } from "./drawingCodec";

export interface ValidatedDrawingPayload {
  value: Record<string, unknown>;
  id: string;
  version: number | undefined;
  tool: DrawingTool;
  points: Point[];
  metadata: ReturnType<typeof getDrawingToolManifestEntry>;
}

export type DrawingPayloadValidation =
  | { payload: ValidatedDrawingPayload }
  | { issue: DrawingDecodeIssue };

export function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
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

function persistentTool(value: unknown): value is DrawingTool {
  return (
    typeof value === "string" &&
    (DRAWING_TOOLS as readonly string[]).includes(value) &&
    getDrawingToolManifestEntry(value as DrawingTool).persistent
  );
}

function invalid(
  code: DrawingDecodeIssue["code"],
  message: string,
  details: Partial<DrawingDecodeIssue> = {},
): DrawingPayloadValidation {
  return { issue: { code, message, ...details } };
}

export function validateDrawingPayload(
  value: unknown,
  currentSchemaVersion: number,
): DrawingPayloadValidation {
  if (!isRecord(value)) return invalid("not-object", "Drawing must be an object");
  const version = value.schemaVersion;
  if (
    version !== undefined &&
    (!Number.isInteger(version) || Number(version) < 0 || Number(version) > currentSchemaVersion)
  ) {
    return invalid("unsupported-version", "Drawing schema version is not supported", {
      schemaVersion: typeof version === "number" ? version : undefined,
    });
  }
  if (!persistentTool(value.tool)) {
    return invalid("unknown-tool", "Drawing tool is unknown or non-persistent", {
      tool: typeof value.tool === "string" ? value.tool : undefined,
      schemaVersion: typeof version === "number" ? version : undefined,
    });
  }
  if (typeof value.id !== "string" || value.id.trim() === "") {
    return invalid("invalid-id", "Drawing id is required", { tool: value.tool });
  }
  const points = decodePoints(value.points);
  const metadata = getDrawingToolManifestEntry(value.tool);
  if (
    !points ||
    points.length < metadata.minPoints ||
    (metadata.maxPoints !== undefined && points.length > metadata.maxPoints)
  ) {
    return invalid("invalid-points", "Drawing points must contain finite coordinates", {
      tool: value.tool,
    });
  }
  if (
    value.color !== undefined && typeof value.color !== "string" ||
    value.lineWidth !== undefined && (!finite(value.lineWidth) || value.lineWidth <= 0)
  ) {
    return invalid("invalid-style", "Drawing style fields are invalid", { tool: value.tool });
  }
  return {
    payload: {
      value,
      id: value.id.trim(),
      version: typeof version === "number" ? version : undefined,
      tool: value.tool,
      points,
      metadata,
    },
  };
}
