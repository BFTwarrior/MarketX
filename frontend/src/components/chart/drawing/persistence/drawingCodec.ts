import type { Drawing, DrawingTemplate } from "@/types";
// Relative import: this codec is loaded by the Node contract suite, which has no bundler-only path alias.
import { isRecord } from "../../../../utils/isRecord";
import { normalizeDrawingPayload, normalizedAnchorRadiusFields } from "./drawingCodecNormalization";
import { validateDrawingPayload } from "./drawingCodecValidation";

export {
  MAX_ANCHOR_RADIUS,
  MIN_ANCHOR_RADIUS,
  normalizedAnchorRadiusFields,
} from "./drawingCodecNormalization";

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

function issue(
  value: unknown,
  decodedIssue: DrawingDecodeIssue,
): DrawingDecodeResult {
  return {
    drawing: null,
    issue: decodedIssue,
    quarantined: value,
    migrated: false,
  };
}

export function decodeDrawing(value: unknown): DrawingDecodeResult {
  const validation = validateDrawingPayload(value, CURRENT_DRAWING_SCHEMA_VERSION);
  if ("issue" in validation) {
    return issue(value, validation.issue);
  }
  return {
    drawing: normalizeDrawingPayload(validation.payload, CURRENT_DRAWING_SCHEMA_VERSION),
    migrated: validation.payload.version !== CURRENT_DRAWING_SCHEMA_VERSION,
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
