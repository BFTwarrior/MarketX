import type { Drawing } from "@/types";
import type { Projector } from "../drawingRenderer";
import { getTool } from "../tools/ToolRegistry";
import { getDrawingToolManifestEntry } from "../../../../types/drawingToolManifest";
import { paintSelectedAxisHighlights } from "../tools/plugins/axisSelectionHighlights";
import { PerformanceMonitor } from "./PerformanceMonitor";
import { SpatialIndex } from "./SpatialIndex";
import {
  buildStaticSceneCache,
  canReuseStaticSceneCache,
  compositeStaticLayer,
  disposeStaticSceneCache,
  paintDrawingRange,
  partitionStaticScene,
  type StaticSceneCache,
  type StaticSceneCacheInput,
} from "./staticSceneCache";
import { setAnchorBackground } from "./controlPoints";
import { paintHoverAnchors } from "./canvasRenderOverlays";
import type { RenderFrameData } from "./CanvasRendererTypes";

interface FrameMetrics {
  drawingsHash: string;
  selectedHash: string;
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  rect: DOMRect;
  dpr: number;
  canvasWidth: number;
  canvasHeight: number;
  projector: Projector;
  viewportFollowing: boolean;
  startedAt: number;
}

interface PreparedScene {
  all: Drawing[];
  sorted: Drawing[];
  partition: ReturnType<typeof partitionStaticScene>;
  interactionActive: boolean;
  hovered: Drawing | null;
}

export class CanvasRenderScene {
  private readonly spatialIndex = new SpatialIndex();
  private spatialDrawingsRef: Drawing[] | null = null;
  private spatialCanvasW = -1;
  private spatialCanvasH = -1;
  private spatialHidden = false;
  private spatialInvalidated = true;
  private staticSceneCache: StaticSceneCache | null = null;

  constructor(
    private readonly toX: Projector["toX"],
    private readonly toY: Projector["toY"],
    private readonly perf = PerformanceMonitor.get(),
  ) {}

  invalidateForForcedRender(): void {
    this.spatialInvalidated = true;
    this.disposeCache();
  }

  invalidateSpatialIndex(): void {
    this.spatialInvalidated = true;
  }

  invalidateStaticCache(): void {
    this.disposeCache();
  }

  dispose(): void {
    this.disposeCache();
  }

  render(data: RenderFrameData, frame: FrameMetrics): void {
    const scene = this.prepareScene(data, frame);
    setAnchorBackground(data.anchorBackground);
    const cache = this.prepareCache(data, frame, scene);
    this.paint(data, frame, scene, cache);
  }

  private disposeCache(): void {
    disposeStaticSceneCache(this.staticSceneCache);
    this.staticSceneCache = null;
  }

  private applyLivePoints(data: RenderFrameData): Drawing[] {
    let drawings: Drawing[] = data.drawingsHidden ? [] : data.drawings;
    if (!data.livePoints || data.livePoints.size === 0) return drawings;
    for (let index = 0; index < drawings.length; index++) {
      const points = data.livePoints.get(drawings[index].id);
      if (!points) continue;
      if (drawings === data.drawings) drawings = [...drawings];
      drawings[index] = { ...drawings[index], points, _dragging: true };
    }
    return drawings;
  }

  private createPendingDrawing(data: RenderFrameData): Drawing | null {
    const machine = data.machine;
    if (machine?.state !== "Drawing" || machine.anchors.length === 0) return null;
    const tool = machine.drawingTool ?? data.activeTool;
    if (machine.anchors.length < (getTool(tool)?.minPoints ?? 2)) return null;
    return {
      id: "__pending",
      tool,
      color: data.drawColor,
      lineWidth: 1.5,
      points: machine.anchors,
      visible: true,
    } as Drawing;
  }

  private createLiveOverrides(
    data: RenderFrameData,
    drawings: Drawing[],
    pendingDrawing: Drawing | null,
  ): Map<string, Drawing> {
    const overrides = new Map<string, Drawing>();
    if (data.livePoints?.size) {
      for (const drawing of drawings) {
        if (data.livePoints.has(drawing.id)) overrides.set(drawing.id, drawing);
      }
    }
    if (pendingDrawing) overrides.set(pendingDrawing.id, pendingDrawing);
    return overrides;
  }

  private queryViewport(
    data: RenderFrameData,
    frame: FrameMetrics,
    drawings: Drawing[],
    overrides: Map<string, Drawing>,
  ): Drawing[] {
    const canReuse = overrides.size > 0 && !this.spatialInvalidated &&
      this.spatialDrawingsRef === data.drawings &&
      this.spatialCanvasW === frame.canvasWidth &&
      this.spatialCanvasH === frame.canvasHeight &&
      this.spatialHidden === data.drawingsHidden;
    if (canReuse) {
      return this.spatialIndex.queryViewportWithOverrides(
        0, 0, frame.rect.width, frame.rect.height, overrides,
      );
    }
    this.spatialIndex.rebuild(drawings, this.toX, this.toY);
    const viewport = overrides.size
      ? this.spatialIndex.queryViewportWithOverrides(
          0, 0, frame.rect.width, frame.rect.height, overrides,
        )
      : this.spatialIndex.queryViewport(0, 0, frame.rect.width, frame.rect.height);
    this.spatialDrawingsRef = data.drawings;
    this.spatialCanvasW = frame.canvasWidth;
    this.spatialCanvasH = frame.canvasHeight;
    this.spatialHidden = data.drawingsHidden;
    this.spatialInvalidated = false;
    return viewport;
  }

  private includeAlwaysRendered(drawings: Drawing[], viewport: Drawing[]): void {
    const viewportIds = new Set(viewport.map((drawing) => drawing.id));
    for (const drawing of drawings) {
      if (
        drawing.visible !== false &&
        getDrawingToolManifestEntry(drawing.tool).viewportCulling === "always-render" &&
        !viewportIds.has(drawing.id)
      ) {
        viewport.push(drawing);
        viewportIds.add(drawing.id);
      }
    }
  }

  private prepareScene(data: RenderFrameData, frame: FrameMetrics): PreparedScene {
    const drawings = this.applyLivePoints(data);
    const pendingDrawing = this.createPendingDrawing(data);
    const overrides = this.createLiveOverrides(data, drawings, pendingDrawing);
    const viewport = this.queryViewport(data, frame, drawings, overrides);
    this.includeAlwaysRendered(drawings, viewport);
    const sorted = [...viewport].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
    const dynamicIds = new Set<string>();
    if (data.draggingId) dynamicIds.add(data.draggingId);
    if (data.hoveredId) dynamicIds.add(data.hoveredId);
    for (const id of data.livePoints?.keys() ?? []) dynamicIds.add(id);
    if (pendingDrawing) dynamicIds.add(pendingDrawing.id);
    const interactionActive = data.draggingId !== null ||
      (data.livePoints?.size ?? 0) > 0 ||
      (data.machine?.state === "Drawing" && data.machine.anchors.length > 0);
    return {
      all: pendingDrawing ? [...drawings, pendingDrawing] : drawings,
      sorted,
      partition: partitionStaticScene(sorted, dynamicIds),
      interactionActive,
      hovered: data.hoveredId
        ? sorted.find((drawing) => drawing.id === data.hoveredId && drawing.visible !== false) ?? null
        : null,
    };
  }

  private cacheInput(
    data: RenderFrameData,
    frame: FrameMetrics,
    scene: PreparedScene,
  ): StaticSceneCacheInput {
    return {
      drawingsHash: frame.drawingsHash,
      drawingsHidden: data.drawingsHidden,
      selectedDrawingId: data.selectedDrawingId,
      selectedDrawingIds: data.selectedDrawingIds,
      selectedDrawingIdsHash: frame.selectedHash,
      canvasW: frame.canvasWidth,
      canvasH: frame.canvasHeight,
      cssWidth: frame.rect.width,
      cssHeight: frame.rect.height,
      dpr: frame.dpr,
      barIntervalSeconds: data.barIntervalSeconds,
      marketContext: data.marketContext,
      language: data.language,
      partition: scene.partition,
      sorted: scene.sorted,
      sourceCanvas: frame.canvas,
      projector: frame.projector,
    };
  }

  private prepareCache(
    data: RenderFrameData,
    frame: FrameMetrics,
    scene: PreparedScene,
  ): StaticSceneCache | null {
    if (!scene.interactionActive || frame.viewportFollowing) {
      this.disposeCache();
      return null;
    }
    const input = this.cacheInput(data, frame, scene);
    if (!this.staticSceneCache || !canReuseStaticSceneCache(this.staticSceneCache, input)) {
      this.disposeCache();
      this.staticSceneCache = buildStaticSceneCache(input);
    }
    return this.staticSceneCache;
  }

  private paintLayers(
    data: RenderFrameData,
    frame: FrameMetrics,
    scene: PreparedScene,
    cache: StaticSceneCache | null,
  ): void {
    const paintRange = (start: number, end: number) => paintDrawingRange(
      frame.context, scene.sorted, start, end, frame.projector,
      data.selectedDrawingId, data.selectedDrawingIds,
    );
    if (!cache) {
      paintRange(0, scene.sorted.length);
      return;
    }
    const start = cache.firstDynamicIndex;
    const end = cache.lastDynamicIndex + 1;
    if (cache.prefixCanvas) compositeStaticLayer(frame.context, cache.prefixCanvas);
    else paintRange(0, start);
    paintRange(start, end);
    if (cache.suffixCanvas) compositeStaticLayer(frame.context, cache.suffixCanvas);
    else paintRange(end, scene.sorted.length);
  }

  private paintOverlays(
    data: RenderFrameData,
    frame: FrameMetrics,
    scene: PreparedScene,
  ): void {
    if (!data.drawingsHidden) {
      paintSelectedAxisHighlights(
        frame.context,
        data.axisHighlightDrawings ?? scene.sorted,
        data.selectedDrawingId,
        data.selectedDrawingIds,
        frame.projector,
      );
    }
    const hovered = scene.hovered;
    if (hovered && !data.draggingId && !data.drawingsHidden &&
      data.selectedDrawingId !== hovered.id && !data.selectedDrawingIds?.has(hovered.id)) {
      paintHoverAnchors(frame.context, hovered, frame.projector, data.hoveredAnchorIndex ?? -1);
    }
  }

  private paint(
    data: RenderFrameData,
    frame: FrameMetrics,
    scene: PreparedScene,
    cache: StaticSceneCache | null,
  ): void {
    this.paintLayers(data, frame, scene, cache);
    this.paintOverlays(data, frame, scene);
    const drawn = scene.sorted.filter((drawing) => drawing.visible !== false).length;
    this.perf.recordFrame(
      performance.now() - frame.startedAt,
      0,
      drawn,
      scene.all.length - drawn,
      scene.all.length,
    );
  }
}
