import type { Drawing } from "../../../../types";

export type DrawingLivePreviewToken = string;

export interface DrawingLivePreviewContext {
  symbol: string;
  layoutId: string;
  chartId: string;
}

export interface DrawingLivePreviewSnapshot {
  token: DrawingLivePreviewToken;
  source: DrawingLivePreviewContext;
  drawings: readonly Drawing[];
}

let nextToken = 0;
let snapshots = new Map<DrawingLivePreviewToken, DrawingLivePreviewSnapshot>();
let snapshotView: readonly DrawingLivePreviewSnapshot[] = [];
const listeners = new Set<() => void>();

export function createDrawingLivePreviewToken(): DrawingLivePreviewToken {
  nextToken += 1;
  return `drawing-live-preview-${nextToken}`;
}

export function getDrawingLivePreviewSnapshot(): readonly DrawingLivePreviewSnapshot[] {
  return snapshotView;
}

export function subscribeDrawingLivePreview(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function publishDrawingLivePreview(
  token: DrawingLivePreviewToken,
  source: DrawingLivePreviewContext,
  drawings: readonly Drawing[],
): void {
  const shareable = drawings.filter((drawing) => {
    const binding = drawing.sync;
    if (!binding || binding.symbol !== source.symbol) return false;
    if (binding.mode === "global") return true;
    return binding.mode === "layout-symbol" && binding.layoutId === source.layoutId;
  });
  if (shareable.length === 0) {
    clearDrawingLivePreview(token);
    return;
  }

  snapshots.set(token, {
    token,
    source: { ...source },
    drawings: shareable.map((drawing) => ({
      ...drawing,
      points: drawing.points.map((point) => ({ ...point })),
    })),
  });
  publishSnapshotView();
}

export function clearDrawingLivePreview(token: DrawingLivePreviewToken | null): void {
  if (!token || !snapshots.delete(token)) return;
  publishSnapshotView();
}

export function mergeDrawingLivePreviews(
  committed: readonly Drawing[],
  previews: readonly DrawingLivePreviewSnapshot[],
  target: Pick<DrawingLivePreviewContext, "symbol" | "layoutId">,
): Drawing[] {
  const committedById = new Map(committed.map((drawing) => [drawing.id, drawing]));
  const overrides = new Map<string, Drawing>();
  for (const snapshot of previews) {
    for (const preview of snapshot.drawings) {
      const binding = preview.sync;
      if (!binding || binding.symbol !== target.symbol) continue;
      if (
        binding.mode !== "global" &&
        (binding.mode !== "layout-symbol" || binding.layoutId !== target.layoutId)
      ) continue;
      const base = committedById.get(preview.id);
      if (!base || !sameSyncBinding(base, preview)) continue;
      overrides.set(preview.id, {
        ...base,
        points: preview.points.map((point) => ({ ...point })),
        ...(Object.prototype.hasOwnProperty.call(preview, "gann")
          ? { gann: preview.gann }
          : {}),
      });
    }
  }
  return committed.map((drawing) => overrides.get(drawing.id) ?? drawing);
}

function sameSyncBinding(left: Drawing, right: Drawing): boolean {
  return left.sync?.mode === right.sync?.mode &&
    left.sync?.symbol === right.sync?.symbol &&
    left.sync?.layoutId === right.sync?.layoutId &&
    left.sync?.chartId === right.sync?.chartId;
}

function publishSnapshotView(): void {
  snapshotView = [...snapshots.values()];
  for (const listener of listeners) listener();
}
