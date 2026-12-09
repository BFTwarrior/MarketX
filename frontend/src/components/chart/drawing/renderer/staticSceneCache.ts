/**
 * The static half of the drawing overlay: everything that does not change while
 * a drawing is being dragged is painted once into an offscreen layer and then
 * blitted.
 *
 * `partitionStaticScene` splits the draw order into a static prefix, a dynamic
 * window, and a static suffix. Keeping the dynamic drawings in one contiguous
 * window is what lets the two static sides be cached independently — otherwise a
 * dragged drawing could slide above or below a neighbour with a different
 * z-index and invalidate both caches on every frame.
 *
 * Extracted from `CanvasRenderer.ts`. That file is the rAF loop and the live
 * painting path; this one is the cache policy, which is pure given its inputs.
 *
 * Rule for future work: geometry and caching only — no rAF, no DOM events.
 */

import type { Drawing } from "@/types";
import { renderDrawing, type Projector } from "../drawingRenderer";
import { getTool } from "../tools/ToolRegistry";
import { getDrawingToolManifestEntry } from "../../../../types/drawingToolManifest";
import { pointGeometrySignature } from "./pointGeometrySignature";

// Two 1080p layers at DPR 2 fit just under this budget (~64 MiB RGBA). Larger
// viewports cache only the more valuable side of the active drawing, or fall
// back to direct painting when even one layer would be too expensive.
const MAX_STATIC_CACHE_PIXELS = 16 * 1024 * 1024;

export interface StaticScenePartition {
  firstDynamicIndex: number;
  lastDynamicIndex: number;
}

/**
 * Keep all dynamic drawings in one ordered window. The static prefix/suffix
 * can then be cached independently without moving a dragged drawing above or
 * below neighbours with a different z-index.
 */
export function partitionStaticScene(
  drawings: readonly Pick<Drawing, "id">[],
  dynamicIds: ReadonlySet<string>,
): StaticScenePartition {
  let firstDynamicIndex = drawings.length;
  let lastDynamicIndex = drawings.length - 1;
  for (let i = 0; i < drawings.length; i++) {
    if (!dynamicIds.has(drawings[i].id)) continue;
    if (firstDynamicIndex === drawings.length) firstDynamicIndex = i;
    lastDynamicIndex = i;
  }
  return { firstDynamicIndex, lastDynamicIndex };
}

export interface StaticSceneCache {
  drawingsHash: string;
  drawingsHidden: boolean;
  selectedDrawingId: string | null;
  selectedDrawingIdsHash: string;
  canvasW: number;
  canvasH: number;
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  barIntervalSeconds: Projector["barIntervalSeconds"];
  marketContext: Projector["market"];
  language: Projector["language"];
  firstDynamicIndex: number;
  lastDynamicIndex: number;
  prefixDrawings: Drawing[];
  suffixDrawings: Drawing[];
  prefixSelection: boolean[];
  suffixSelection: boolean[];
  prefixCanvas: HTMLCanvasElement | null;
  suffixCanvas: HTMLCanvasElement | null;
}

export interface StaticSceneCacheInput {
  drawingsHash: string;
  drawingsHidden: boolean;
  selectedDrawingId: string | null;
  selectedDrawingIds: Set<string> | undefined;
  selectedDrawingIdsHash: string;
  canvasW: number;
  canvasH: number;
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  barIntervalSeconds: Projector["barIntervalSeconds"];
  marketContext: Projector["market"];
  language: Projector["language"];
  partition: StaticScenePartition;
  sorted: Drawing[];
  sourceCanvas: HTMLCanvasElement;
  projector: Projector;
}

export function isSelected(
  drawing: Drawing,
  selectedDrawingId: string | null,
  selectedDrawingIds: Set<string> | undefined,
): boolean {
  return (
    drawing.id === selectedDrawingId ||
    selectedDrawingIds?.has(drawing.id) === true
  );
}

export function paintDrawing(
  g: CanvasRenderingContext2D,
  drawing: Drawing,
  projector: Projector,
  selected: boolean,
): void {
  g.strokeStyle = drawing.color;
  g.fillStyle = drawing.color;
  // Same rule as the canvas path: selection does not change stroke width.
  g.lineWidth = drawing.lineWidth || 1.5;
  if (!drawing._textEditing) {
    renderDrawing(g, drawing, projector, selected);
    return;
  }

  // The shared DOM editor is deliberately transparent, like TradingView's.
  // Suppress canvas glyphs for only the drawing being edited while preserving
  // its non-text geometry and selection handles. Intercepting the two canvas
  // text primitives keeps this behavior common to every current and future
  // text-capable drawing adapter.
  const fillText = g.fillText;
  const strokeText = g.strokeText;
  g.fillText = () => undefined;
  g.strokeText = () => undefined;
  try {
    renderDrawing(g, drawing, projector, selected);
  } finally {
    g.fillText = fillText;
    g.strokeText = strokeText;
  }
}

export function paintDrawingRange(
  g: CanvasRenderingContext2D,
  drawings: readonly Drawing[],
  start: number,
  end: number,
  projector: Projector,
  selectedDrawingId: string | null,
  selectedDrawingIds: Set<string> | undefined,
): void {
  for (let i = start; i < end; i++) {
    const drawing = drawings[i];
    if (drawing.visible === false) continue;
    paintDrawing(
      g,
      drawing,
      projector,
      isSelected(drawing, selectedDrawingId, selectedDrawingIds),
    );
  }
}

export function createStaticLayer(
  sourceCanvas: HTMLCanvasElement,
  canvasW: number,
  canvasH: number,
  dpr: number,
  drawings: readonly Drawing[],
  projector: Projector,
  selectedDrawingId: string | null,
  selectedDrawingIds: Set<string> | undefined,
): HTMLCanvasElement | null {
  try {
    const layer = sourceCanvas.ownerDocument.createElement("canvas");
    layer.width = canvasW;
    layer.height = canvasH;
    const context = layer.getContext("2d");
    if (!context) {
      layer.width = 0;
      layer.height = 0;
      return null;
    }
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintDrawingRange(
      context,
      drawings,
      0,
      drawings.length,
      projector,
      selectedDrawingId,
      selectedDrawingIds,
    );
    return layer;
  } catch {
    // Canvas allocation can fail on very large surfaces or constrained GPUs.
    // Direct rendering remains the correctness-preserving fallback.
    return null;
  }
}

export function buildStaticSceneCache(input: StaticSceneCacheInput): StaticSceneCache {
  const { firstDynamicIndex, lastDynamicIndex } = input.partition;
  const prefixDrawings = input.sorted.slice(0, firstDynamicIndex);
  const suffixDrawings = input.sorted.slice(lastDynamicIndex + 1);
  const prefixSelection = prefixDrawings.map((drawing) =>
    isSelected(
      drawing,
      input.selectedDrawingId,
      input.selectedDrawingIds,
    ),
  );
  const suffixSelection = suffixDrawings.map((drawing) =>
    isSelected(
      drawing,
      input.selectedDrawingId,
      input.selectedDrawingIds,
    ),
  );
  const layerPixels = input.canvasW * input.canvasH;
  let cachePrefix = prefixDrawings.length > 0;
  let cacheSuffix = suffixDrawings.length > 0;

  if (layerPixels <= 0 || layerPixels > MAX_STATIC_CACHE_PIXELS) {
    cachePrefix = false;
    cacheSuffix = false;
  } else if (
    Number(cachePrefix) * layerPixels +
      Number(cacheSuffix) * layerPixels >
    MAX_STATIC_CACHE_PIXELS
  ) {
    // Keep one full-size layer and directly paint the smaller static side.
    cachePrefix = prefixDrawings.length >= suffixDrawings.length;
    cacheSuffix = !cachePrefix;
  }

  return {
    drawingsHash: input.drawingsHash,
    drawingsHidden: input.drawingsHidden,
    selectedDrawingId: input.selectedDrawingId,
    selectedDrawingIdsHash: input.selectedDrawingIdsHash,
    canvasW: input.canvasW,
    canvasH: input.canvasH,
    cssWidth: input.cssWidth,
    cssHeight: input.cssHeight,
    dpr: input.dpr,
    barIntervalSeconds: input.barIntervalSeconds,
    marketContext: input.marketContext,
    language: input.language,
    firstDynamicIndex,
    lastDynamicIndex,
    prefixDrawings,
    suffixDrawings,
    prefixSelection,
    suffixSelection,
    prefixCanvas: cachePrefix
      ? createStaticLayer(
          input.sourceCanvas,
          input.canvasW,
          input.canvasH,
          input.dpr,
          prefixDrawings,
          input.projector,
          input.selectedDrawingId,
          input.selectedDrawingIds,
        )
      : null,
    suffixCanvas: cacheSuffix
      ? createStaticLayer(
          input.sourceCanvas,
          input.canvasW,
          input.canvasH,
          input.dpr,
          suffixDrawings,
          input.projector,
          input.selectedDrawingId,
          input.selectedDrawingIds,
        )
      : null,
  };
}

export function sameDrawingRefs(
  cached: readonly Drawing[],
  drawings: readonly Drawing[],
  start: number,
): boolean {
  if (start < 0 || cached.length > drawings.length - start) return false;
  for (let i = 0; i < cached.length; i++) {
    if (cached[i] !== drawings[start + i]) return false;
  }
  return true;
}

export function sameSelectionFlags(
  cached: readonly boolean[],
  drawings: readonly Drawing[],
  start: number,
  selectedDrawingId: string | null,
  selectedDrawingIds: Set<string> | undefined,
): boolean {
  if (start < 0 || cached.length > drawings.length - start) return false;
  for (let i = 0; i < cached.length; i++) {
    if (
      cached[i] !==
      isSelected(drawings[start + i], selectedDrawingId, selectedDrawingIds)
    ) {
      return false;
    }
  }
  return true;
}

export function canReuseStaticSceneCache(
  cache: StaticSceneCache,
  input: StaticSceneCacheInput,
): boolean {
  const { firstDynamicIndex, lastDynamicIndex } = input.partition;
  return (
    cache.drawingsHash === input.drawingsHash &&
    cache.drawingsHidden === input.drawingsHidden &&
    cache.selectedDrawingId === input.selectedDrawingId &&
    cache.selectedDrawingIdsHash === input.selectedDrawingIdsHash &&
    cache.canvasW === input.canvasW &&
    cache.canvasH === input.canvasH &&
    cache.cssWidth === input.cssWidth &&
    cache.cssHeight === input.cssHeight &&
    cache.dpr === input.dpr &&
    cache.barIntervalSeconds === input.barIntervalSeconds &&
    cache.marketContext === input.marketContext &&
    cache.language === input.language &&
    cache.firstDynamicIndex === firstDynamicIndex &&
    cache.lastDynamicIndex === lastDynamicIndex &&
    cache.prefixDrawings.length === firstDynamicIndex &&
    cache.suffixDrawings.length ===
      input.sorted.length - (lastDynamicIndex + 1) &&
    sameDrawingRefs(cache.prefixDrawings, input.sorted, 0) &&
    sameSelectionFlags(
      cache.prefixSelection,
      input.sorted,
      0,
      input.selectedDrawingId,
      input.selectedDrawingIds,
    ) &&
    sameDrawingRefs(
      cache.suffixDrawings,
      input.sorted,
      lastDynamicIndex + 1,
    ) &&
    sameSelectionFlags(
      cache.suffixSelection,
      input.sorted,
      lastDynamicIndex + 1,
      input.selectedDrawingId,
      input.selectedDrawingIds,
    )
  );
}

export function compositeStaticLayer(
  target: CanvasRenderingContext2D,
  layer: HTMLCanvasElement,
): void {
  target.save();
  // Both canvases already contain DPR-scaled pixels. Copy in device space to
  // avoid a second scale/filter pass while retaining the target's CSS transform.
  target.setTransform(1, 0, 0, 1, 0, 0);
  target.drawImage(layer, 0, 0);
  target.restore();
}

export function disposeStaticSceneCache(cache: StaticSceneCache | null): void {
  if (!cache) return;
  if (cache.prefixCanvas) {
    cache.prefixCanvas.width = 0;
    cache.prefixCanvas.height = 0;
  }
  if (cache.suffixCanvas) {
    cache.suffixCanvas.width = 0;
    cache.suffixCanvas.height = 0;
  }
}
