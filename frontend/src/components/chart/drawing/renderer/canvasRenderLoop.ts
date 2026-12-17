import { CoordinateCache } from "./CoordinateCache";
import { PerformanceMonitor } from "./PerformanceMonitor";
import {
  sameRenderMemoState,
  selectedIdsHash,
  type RenderMemoState,
} from "./renderMemo";
import { selectedAxisHighlightsSignature } from "../tools/plugins/axisSelectionHighlights";
import { controlPointInteraction } from "./canvasRenderOverlays";
import {
  DrawingSignatureCache,
  livePointsSignature,
  machineAnchorsSignature,
} from "./canvasRenderSignature";
import { CanvasRenderScene } from "./canvasRenderScene";
import type { RenderFrameData, RenderLoop, RenderLoopDeps } from "./CanvasRendererTypes";
import type { Projector } from "../drawingRenderer";

const VIEWPORT_FOLLOW_MS = 450;

interface CanvasDimensions {
  rect: DOMRect;
  width: number;
  height: number;
  dpr: number;
  startedAt: number;
}

export class CanvasRenderLoop implements RenderLoop {
  private readonly coordinateCache = new CoordinateCache();
  private readonly performanceMonitor = PerformanceMonitor.get();
  private readonly scene: CanvasRenderScene;
  private readonly drawingsSignature = new DrawingSignatureCache();
  private readonly toX: (time: number) => number | null;
  private readonly toY: (price: number) => number | null;
  private dirty = true;
  private forceNext = true;
  private viewportFollowUntil = 0;
  private rafId: number | null = null;
  private lastMemoState: RenderMemoState | null = null;
  private lastSelectedIdsRef: Set<string> | undefined;
  private lastSelectedIdsHash = "-";
  private unsubscribeVersion: (() => void) | undefined;

  constructor(private readonly deps: RenderLoopDeps) {
    this.toX = (time) => this.coordinateCache.timeToX(time, deps.toX);
    this.toY = (price) => this.coordinateCache.priceToY(price, deps.toY);
    this.scene = new CanvasRenderScene(this.toX, this.toY, this.performanceMonitor);
  }

  start(): this {
    if (this.deps.onVersionChange) {
      this.unsubscribeVersion = this.deps.onVersionChange(() => this.markDirty(true, true));
    }
    this.schedule();
    return this;
  }

  readonly markDirty = (force = false, followViewport = false): void => {
    if (force) {
      this.forceNext = true;
      this.scene.invalidateSpatialIndex();
    }
    if (followViewport) {
      this.viewportFollowUntil = Math.max(
        this.viewportFollowUntil,
        performance.now() + VIEWPORT_FOLLOW_MS,
      );
    }
    this.dirty = true;
    this.schedule();
  };

  readonly renderNow = (): void => {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.viewportFollowUntil = 0;
    this.forceNext = true;
    this.scene.invalidateSpatialIndex();
    this.render();
  };

  readonly destroy = (): void => {
    this.unsubscribeVersion?.();
    this.scene.dispose();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  };

  private schedule(): void {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => this.render());
  }

  private createDimensions(canvas: HTMLCanvasElement): CanvasDimensions {
    const startedAt = performance.now();
    this.coordinateCache.nextFrame();
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.round(rect.width * dpr);
    const height = Math.round(rect.height * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    return { rect, width, height, dpr, startedAt };
  }

  private selectedIdsHash(ids: Set<string> | undefined): string {
    if (ids !== this.lastSelectedIdsRef) {
      this.lastSelectedIdsHash = selectedIdsHash(ids);
      this.lastSelectedIdsRef = ids;
    }
    return this.lastSelectedIdsHash;
  }

  private createMemoState(
    data: RenderFrameData,
    dimensions: CanvasDimensions,
  ): { state: RenderMemoState; drawingsHash: string; selectedHash: string } {
    const machine = data.machine;
    const drawingsHash = this.drawingsSignature.get(data.drawings);
    const selectedHash = this.selectedIdsHash(data.selectedDrawingIds);
    const state: RenderMemoState = {
      drawingsHash,
      axisHighlightHash: selectedAxisHighlightsSignature(
        data.axisHighlightDrawings ?? data.drawings,
        data.selectedDrawingId,
        data.selectedDrawingIds,
      ),
      selectedDrawingId: data.selectedDrawingId,
      selectedDrawingIdsHash: selectedHash,
      drawingsHidden: data.drawingsHidden,
      machineState: machine?.state ?? "",
      machineAnchorsSig: machineAnchorsSignature(machine?.anchors),
      activeTool: data.activeTool,
      drawColor: data.drawColor,
      liveHash: livePointsSignature(data.livePoints),
      hoveredId: data.hoveredId,
      hoveredAnchorIndex: data.hoveredAnchorIndex ?? -1,
      canvasW: dimensions.width,
      canvasH: dimensions.height,
      barIntervalSeconds: data.barIntervalSeconds ?? 60,
      marketContext: data.marketContext,
      language: data.language,
    };
    return { state, drawingsHash, selectedHash };
  }

  private createProjector(data: RenderFrameData, dimensions: CanvasDimensions): Projector {
    return {
      controlPointInteraction: controlPointInteraction(data),
      hoveredDrawingId: data.hoveredId,
      toX: this.toX,
      toY: this.toY,
      width: dimensions.rect.width,
      height: dimensions.rect.height,
      paneHeight: data.paneHeight,
      barIntervalSeconds: data.barIntervalSeconds,
      market: data.marketContext,
      language: data.language,
    };
  }

  private paintFrame(
    canvas: HTMLCanvasElement,
    data: RenderFrameData,
    dimensions: CanvasDimensions,
    drawingsHash: string,
    selectedHash: string,
  ): void {
    const context = canvas.getContext("2d")!;
    context.setTransform(dimensions.dpr, 0, 0, dimensions.dpr, 0, 0);
    context.clearRect(0, 0, dimensions.rect.width, dimensions.rect.height);
    this.recordProjectedPriceReference(canvas, data);
    this.scene.render(data, {
      drawingsHash,
      selectedHash,
      canvas,
      context,
      rect: dimensions.rect,
      dpr: dimensions.dpr,
      canvasWidth: dimensions.width,
      canvasHeight: dimensions.height,
      projector: this.createProjector(data, dimensions),
      viewportFollowing: this.viewportFollowUntil > performance.now(),
      startedAt: dimensions.startedAt,
    });
  }

  private recordProjectedPriceReference(canvas: HTMLCanvasElement, data: RenderFrameData): void {
    if (process.env.NODE_ENV === "production" || !canvas.dataset) return;
    const reference = data.drawings.find((drawing) =>
      drawing.visible !== false &&
      drawing.points.some((point) => point.price !== drawing.points[0]?.price),
    );
    canvas.dataset.projectedPriceReference = JSON.stringify(reference?.points.map((point) => ({
      price: point.price,
      y: this.toY(point.price),
    })) ?? []);
  }

  private render(): void {
    this.rafId = null;
    this.dirty = false;
    const canvas = this.deps.canvasRef.current;
    const data = this.deps.getData();
    if (!canvas || !data.chartReady) return;
    const dimensions = this.createDimensions(canvas);
    const memo = this.createMemoState(data, dimensions);
    if (!this.shouldRender(memo.state)) return;
    this.commitMemoState(memo.state);
    this.paintFrame(canvas, data, dimensions, memo.drawingsHash, memo.selectedHash);
    this.scheduleViewportFollow();
  }

  private shouldRender(state: RenderMemoState): boolean {
    const forced = this.forceNext;
    if (!forced && this.lastMemoState && sameRenderMemoState(state, this.lastMemoState)) {
      return false;
    }
    this.forceNext = false;
    if (forced) this.scene.invalidateStaticCache();
    return true;
  }

  private commitMemoState(state: RenderMemoState): void {
    this.lastMemoState = state;
  }

  private scheduleViewportFollow(): void {
    if (this.viewportFollowUntil <= performance.now()) return;
    this.forceNext = true;
    this.dirty = true;
    this.schedule();
  }
}
