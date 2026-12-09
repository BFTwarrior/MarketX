/**
 * DrawingRendererLoop — rAF-based render loop for drawing overlays.
 */
import type { Drawing } from "@/types";
import { renderDrawing, type Projector } from "../drawingRenderer";
import type { Point } from "@/types";
import type { RefObject } from "react";
import { getTool } from "../tools/ToolRegistry";
import { CoordinateCache } from "./CoordinateCache";
import { SpatialIndex } from "./SpatialIndex";
import { PerformanceMonitor } from "./PerformanceMonitor";
import {
  sameRenderMemoState,
  selectedIdsHash,
  type RenderMemoState,
} from "./renderMemo";
import { getDrawingToolManifestEntry } from "../../../../types/drawingToolManifest";
import { pointGeometrySignature } from "./pointGeometrySignature";
import {
  buildStaticSceneCache,
  canReuseStaticSceneCache,
  compositeStaticLayer,
  disposeStaticSceneCache,
  partitionStaticScene,
  paintDrawingRange,
  type StaticSceneCache,
  type StaticSceneCacheInput,
} from "./staticSceneCache";
import {
  paintAnchor,
  resetAnchorRenderState,
  setAnchorBackground,
  setAnchorRenderState,
  type ControlPointInteraction,
} from "./controlPoints";
import {
  paintSelectedAxisHighlights,
  selectedAxisHighlightsSignature,
} from "../tools/plugins/axisSelectionHighlights";

// `partitionStaticScene` keeps its public home here: tests and the render loop
// both import it from this module, and moving a symbol must not move its API.
export { partitionStaticScene, type StaticScenePartition } from "./staticSceneCache";


const VIEWPORT_FOLLOW_MS = 450;
// Two 1080p layers at DPR 2 fit just under this budget (~64 MiB RGBA). Larger
// viewports cache only the more valuable side of the active drawing, or fall
// back to direct painting when even one layer would be too expensive.
const MAX_STATIC_CACHE_PIXELS = 16 * 1024 * 1024;


type RenderMachine = {
  state: string;
  anchors: Point[];
  drawingTool: Drawing["tool"] | null;
  dragAnchor?: number;
};

/** Preview the same tool-defined handles on an unselected drawing. */
function paintHoverAnchors(
  g: CanvasRenderingContext2D,
  drawing: Drawing,
  projector: Projector,
  hoveredAnchorIndex: number,
): void {
  const adapter = getTool(drawing.tool);
  if (!adapter) return;
  const anchors = adapter.getAnchors(
    drawing,
    projector.toX,
    projector.toY,
    projector.paneHeight != null ? { height: projector.paneHeight } : undefined,
  );
  const hovered = anchors.find((anchor) => anchor.index === hoveredAnchorIndex);
  setAnchorRenderState({
    selected: false,
    hovered: hovered?.x != null && hovered.y != null ? { x: hovered.x, y: hovered.y } : null,
    phase: "hovered",
  });
  try {
    for (const anchor of anchors) {
      if (anchor.x == null || anchor.y == null) continue;
      paintAnchor(g, anchor.x, anchor.y, anchor.square, anchor.visualRadius, anchor.target === "p3" && ["trendline", "ray", "extendedLine"].includes(drawing.tool));
    }
  } finally {
    resetAnchorRenderState();
  }
}

function controlPointInteraction(
  data: ReturnType<RenderLoopDeps["getData"]>,
): ControlPointInteraction | undefined {
  const dragAnchor = data.machine?.dragAnchor ?? -1;
  if (data.draggingId) {
    if (dragAnchor < 0) return undefined;
    return {
      drawingId: data.draggingId,
      anchorIndex: dragAnchor,
      phase: data.livePoints?.has(data.draggingId) ? "dragging" : "pressed",
    };
  }
  if (data.hoveredId && (data.hoveredAnchorIndex ?? -1) >= 0) {
    return { drawingId: data.hoveredId, anchorIndex: data.hoveredAnchorIndex!, phase: "hovered" };
  }
  return undefined;
}

export interface RenderLoopDeps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  toX: (time: number) => number | null;
  toY: (price: number) => number | null;
  getData: () => {
    drawings: Drawing[];
    /** Full visible drawings list (including delegated package drawings) for axis highlights. */
    axisHighlightDrawings?: Drawing[];
    drawingsHidden: boolean;
    selectedDrawingId: string | null;
    selectedDrawingIds?: Set<string>;
    drawColor: string;
    activeTool: Drawing["tool"];
    machine: RenderMachine | null;
    chartReady: boolean;
    /** Map of drawing ID → live points during drag. */
    livePoints: Map<string, Point[]> | null;
    draggingId: string | null;
    hoveredId: string | null;
    /** Hovered control point of `hoveredId`, or -1 when only the body is hovered. */
    hoveredAnchorIndex?: number | null;
    /** Chart background used as the TradingView anchor fill. */
    anchorBackground?: string;
    /** Pane height (without the time-axis strip) for pane-relative handles. */
    paneHeight?: number;
    barIntervalSeconds?: number;
    marketContext?: Projector["market"];
    /** Interface language used by canvas-drawn chrome. */
    language?: Projector["language"];
  };
  onVersionChange?: (cb: () => void) => () => void;
}

export interface RenderLoop {
  markDirty: (force?: boolean, followViewport?: boolean) => void;
  renderNow: () => void;
  destroy: () => void;
}

export function createRenderLoop(deps: RenderLoopDeps): RenderLoop {
  const {
    canvasRef,
    toX: rawToX,
    toY: rawToY,
    getData,
    onVersionChange,
  } = deps;

  const coordCache = new CoordinateCache();
  const spatialIndex = new SpatialIndex();
  const perf = PerformanceMonitor.get();

  const toX = (time: number) => coordCache.timeToX(time, rawToX);
  const toY = (price: number) => coordCache.priceToY(price, rawToY);

  let dirty = true;
  // Forces the next render to bypass the data-only memo guard. Set when the chart
  // viewport changes (pan/zoom/resize) — the drawing data is unchanged but every
  // (time,price)→pixel mapping has shifted, so the canvas MUST be repainted.
  let forceNext = true;
  // LWC can settle wheel zoom/autoscale across multiple frames. A single forced
  // repaint can sample an intermediate mapping and leave drawings visibly
  // detached until another event happens, so viewport changes keep forcing
  // redraws for a short burst.
  let viewportFollowUntil = 0;
  let rafId: number | null = null;
  let lastMemoState: RenderMemoState | null = null;
  let lastDrawingsRef: Drawing[] | null = null;
  let lastDrawingsHash = "";
  let lastSelectedIdsRef: Set<string> | undefined;
  let lastSelectedIdsHash = "-";
  let spatialDrawingsRef: Drawing[] | null = null;
  let spatialCanvasW = -1;
  let spatialCanvasH = -1;
  let spatialHidden = false;
  let spatialInvalidated = true;
  let staticSceneCache: StaticSceneCache | null = null;

  function drawingsHash(ds: Drawing[]): string {
    if (ds === lastDrawingsRef) return lastDrawingsHash;
    let h = String(ds.length);
    for (let i = 0; i < ds.length; i++) {
      const d = ds[i];
      // Every store mutation advances clientRevision. Keep zIndex explicit as
      // well so ordering-only changes cannot be swallowed by the render memo.
      h +=
        "|" +
        d.id +
        ":r=" +
        (d.clientRevision ?? 0) +
        ":z=" +
        (d.zIndex ?? 0) +
        ":" +
        d.points.length;
      for (let j = 0; j < d.points.length; j++) {
        h += "," + pointGeometrySignature(d.points[j]);
      }
      // Include text/fontSize so text-only updates invalidate the memo.
      if (d.text != null) h += ":text=" + d.text;
      if (d.fontSize != null) h += ":fs=" + d.fontSize;
      if (d._textEditing) h += ":text-editing";
      // Include style fields so colour / width / line-style / fill / opacity /
      // label / visibility edits (toolbar + settings dialog + templates) repaint
      // immediately instead of waiting for the next pan/zoom.
      h +=
        ":st=" +
        d.color +
        "," +
        (d.lineWidth ?? "") +
        "," +
        (d.lineStyle ?? "") +
        "," +
        (d.fillColor ?? "") +
        "," +
        (d.opacity ?? "") +
        "," +
        (d.showLabels === false ? "0" : "1") +
        "," +
        (d.visible === false ? "0" : "1");
      h +=
        ":position-forecast=" +
        [
          d.forecastSourceTextColor,
          d.forecastSourceBackgroundColor,
          d.forecastSourceBorderColor,
          d.forecastTargetTextColor,
          d.forecastTargetBackgroundColor,
          d.forecastTargetBorderColor,
          d.forecastSuccessTextColor,
          d.forecastFailureTextColor,
          d.forecastSuccessBackgroundColor,
          d.forecastFailureBackgroundColor,
          d.forecastTransparency,
        ].join(",");
      h +=
        ":anchored-vwap=" +
        [
          d.anchoredVwapSource ?? "hlc3",
          d.anchoredVwapCalculateBands === false ? "0" : "1",
          d.anchoredVwapBandMultiplier ?? 1,
        ].join(",");
      h +=
        ":ghost-feed=" +
        [d.ghostFeedAverageHL ?? "20", d.ghostFeedVariance ?? "50", d.ghostFeedUpColor ?? "#ACE5DC", d.ghostFeedDownColor ?? "#FAA1A4", d.ghostFeedBorderUpColor ?? "#089981", d.ghostFeedBorderDownColor ?? "#F23645", d.ghostFeedWickColor ?? "#808080", d.ghostFeedDrawBorder === false ? "0" : "1", d.ghostFeedDrawWick === false ? "0" : "1", d.ghostFeedTransparency ?? "50"].join(",");
      // Shape/text parity fields (extend, middle line, inner text alignment).
      h +=
        ":x=" +
        (d.extend ?? "") +
        "," +
        (d.showMiddleLine ? "1" : "0") +
        "," +
        (d.middleLineColor ?? "") +
        "," +
        (d.middleLineStyle ?? "") +
        "," +
        (d.bold ? "1" : "0") +
        "," +
        (d.italic ? "1" : "0") +
        "," +
        (d.textColor ?? "") +
        "," +
        (d.textBackground ? "1" : "0") +
        "," +
        (d.textBackgroundColor ?? "") +
        "," +
        (d.textBorder ? "1" : "0") +
        "," +
        (d.textBorderColor ?? "") +
        "," +
        (d.textWrap ? "1" : "0") +
        "," +
        (d.textHAlign ?? "") +
        "," +
        (d.textVAlign ?? "");
      h +=
        ":parity=" +
        (d.lineStart ?? "") +
        "," +
        (d.lineEnd ?? "") +
        "," +
        (d.showMidpoint === false ? "0" : "1") +
        "," +
        (d.showPriceLabels == null ? "u" : d.showPriceLabels ? "1" : "0") +
        (d.showTimeLabel === false ? "0" : "1") +
        "," +
        (d.showStats ? "1" : "0") +
        "," +
        JSON.stringify(d.lineStats ?? []) +
        "," +
        (d.statsLabelTextColor ?? "") +
        "," +
        (d.statsLabelOpacity ?? "") +
        "," +
        (d.statsLabelFontSize ?? "") +
        "," +
        (d.statsLabelBackground === false ? "0" : "1") +
        "," +
        (d.statsLabelBackgroundColor ?? "") +
        "," +
        (d.statsLabelBackgroundOpacity ?? "") +
        "," +
        (d.lineStatsPosition ?? "") +
        "," +
        (d.alwaysShowLineStats ? "1" : "0") +
        "," +
        (d.channelBackground === false ? "0" : "1") +
        "," +
        JSON.stringify(d.channelLevels ?? []);
      h +=
        ":fib=" +
        (d.fibTrendLine === false ? "0" : "1") +
        "," +
        (d.fibTrendLineColor ?? "") +
        "," +
        (d.fibTrendLineWidth ?? "") +
        "," +
        (d.fibTrendLineStyle ?? "") +
        "," +
        (d.fibLevelsLine === false ? "0" : "1") +
        "," +
        (d.fibLevelLineColor ?? "") +
        "," +
        (d.fibLevelLineWidth ?? "") +
        "," +
        (d.fibLevelLineStyle ?? "") +
        "," +
        (d.fibUseOneColor ? "1" : "0") +
        "," +
        (d.fibBackground === false ? "0" : "1") +
        "," +
        (d.fibReverse ? "1" : "0") +
        "," +
        (d.fibShowPrices === false ? "0" : "1") +
        "," +
        (d.fibShowLevels === false ? "0" : "1") +
        "," +
        (d.fibLevelsFormat ?? "") +
        "," +
        (d.fibLabelsHAlign ?? "") +
        "," +
        (d.fibLabelsVAlign ?? "") +
        "," +
        (d.fibShowText === false ? "0" : "1") +
        "," +
        (d.fibTextHAlign ?? "") +
        "," +
        (d.fibTextVAlign ?? "") +
        "," +
        (d.fibLogScale ? "1" : "0") +
        "," +
        JSON.stringify(d.fibLevels ?? []);
      // Long/Short position labels and price-scale bands depend on account
      // sizing, stats visibility, hit handling, and TP/SL colours. These fields
      // can change without moving any point, so they must be part of the memo
      // signature or the canvas will not repaint until a later viewport event.
      h +=
        ":pos=" +
        (d.targetColor ?? "") +
        "," +
        (d.stopColor ?? "") +
        "," +
        (d.accountSize ?? "") +
        "," +
        (d.accountCurrency ?? "") +
        "," +
        (d.lotSize ?? "") +
        "," +
        (d.riskValue ?? "") +
        "," +
        (d.riskUnit ?? "") +
        "," +
        (d.leverage ?? "") +
        "," +
        (d.qtyPrecision ?? "") +
        "," +
        (d.compactStats ? "1" : "0") +
        "," +
        (d.alwaysShowStats === false ? "0" : "1") +
        "," +
        JSON.stringify(d.positionStats ?? []);
      h +=
        ":reg=" +
        [
          d.regressionUpperDeviation,
          d.regressionLowerDeviation,
          d.regressionUseUpperDeviation,
          d.regressionUseLowerDeviation,
          d.regressionSource,
          d.regressionShowBaseLine,
          d.regressionShowUpperLine,
          d.regressionShowLowerLine,
          d.regressionExtendLines,
          d.regressionShowPearsonR,
        ].join(",") +
        ":vp=" +
        [
          d.volumeProfileRowsLayout,
          d.volumeProfileRows,
          d.volumeProfileValueAreaPercent,
          d.volumeProfileWidthPercent,
          d.volumeProfilePlacement,
          d.volumeProfileVolumeMode,
          d.volumeProfileShowHistogram,
          d.volumeProfileShowPointOfControl,
          d.volumeProfileShowValueAreaHigh,
          d.volumeProfileShowValueAreaLow,
        ].join(",") +
        ":gann=" +
        JSON.stringify(d.gann ?? null);
    }
    lastDrawingsRef = ds;
    lastDrawingsHash = h;
    return h;
  }

  function liveHash(pts: Map<string, Point[]> | null): string {
    if (!pts || pts.size === 0) return "-";
    let h = String(pts.size);
    for (const arr of pts.values()) {
      for (const pt of arr)
        h += "," + pointGeometrySignature(pt);
    }
    return h;
  }

  function render() {
    rafId = null;
    dirty = false;
    const canvas = canvasRef.current;
    const data = getData();
    if (!canvas || !data.chartReady) return;
    const t0 = performance.now();
    coordCache.nextFrame();
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const cw = Math.round(rect.width * dpr),
      ch = Math.round(rect.height * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    const m = data.machine;
    const machineState = m?.state ?? "";
    // Signature of the in-progress (rubber-band) anchors. Must include their
    // POSITIONS, not just the count — otherwise the live preview freezes after the
    // first move because the anchor count stops changing while the pointer moves.
    let machineAnchorsSig = "-";
    if (m && m.anchors.length > 0) {
      machineAnchorsSig = String(m.anchors.length);
      for (const a of m.anchors)
        machineAnchorsSig += "," + pointGeometrySignature(a);
    }
    const drawHash = drawingsHash(data.drawings);
    const liveH = liveHash(data.livePoints);
    let selectedHash = lastSelectedIdsHash;
    if (data.selectedDrawingIds !== lastSelectedIdsRef) {
      selectedHash = selectedIdsHash(data.selectedDrawingIds);
      lastSelectedIdsRef = data.selectedDrawingIds;
      lastSelectedIdsHash = selectedHash;
    }
    const memoState: RenderMemoState = {
      drawingsHash: drawHash,
      axisHighlightHash: selectedAxisHighlightsSignature(
        data.axisHighlightDrawings ?? data.drawings,
        data.selectedDrawingId,
        data.selectedDrawingIds,
      ),
      selectedDrawingId: data.selectedDrawingId,
      selectedDrawingIdsHash: selectedHash,
      drawingsHidden: data.drawingsHidden,
      machineState,
      machineAnchorsSig,
      activeTool: data.activeTool,
      drawColor: data.drawColor,
      liveHash: liveH,
      hoveredId: data.hoveredId,
      hoveredAnchorIndex: data.hoveredAnchorIndex ?? -1,
      canvasW: cw,
      canvasH: ch,
      barIntervalSeconds: data.barIntervalSeconds ?? 60,
      marketContext: data.marketContext,
      language: data.language,
    };

    const forcedRender = forceNext;
    if (
      !forcedRender &&
      lastMemoState &&
      sameRenderMemoState(memoState, lastMemoState)
    )
      return;

    forceNext = false;
    if (forcedRender) {
      disposeStaticSceneCache(staticSceneCache);
      staticSceneCache = null;
    }
    lastMemoState = memoState;
    const g = canvas.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, rect.width, rect.height);

    let storeDrawings: Drawing[] = data.drawingsHidden ? [] : data.drawings;
    if (data.livePoints && data.livePoints.size > 0) {
      let copied = false;
      for (let i = 0; i < storeDrawings.length; i++) {
        const pts = data.livePoints.get(storeDrawings[i].id);
        if (pts) {
          if (!copied) {
            storeDrawings = [...storeDrawings];
            copied = true;
          }
          storeDrawings[i] = { ...storeDrawings[i], points: pts, _dragging: true };
        }
      }
    }

    const projector: Projector = {
      controlPointInteraction: controlPointInteraction(data),
      hoveredDrawingId: data.hoveredId,
      toX,
      toY,
      width: rect.width,
      height: rect.height,
      // The canvas covers the pane plus the time-axis strip; TradingView's
      // pane-relative handles need the pane box only.
      paneHeight: data.paneHeight,
      barIntervalSeconds: data.barIntervalSeconds,
      market: data.marketContext,
      language: data.language,
    };
    if (process.env.NODE_ENV !== "production" && canvas.dataset) {
      const reference = data.drawings.find((drawing) => drawing.visible !== false &&
        drawing.points.some((point) => point.price !== drawing.points[0]?.price));
      canvas.dataset.projectedPriceReference = JSON.stringify(reference?.points.map((point) => ({
        price: point.price, y: toY(point.price),
      })) ?? []);
    }
    const pr =
      m?.state === "Drawing" && m.anchors.length > 0 ? m.anchors : null;
    const tool =
      m?.state === "Drawing" ? (m.drawingTool ?? data.activeTool) : null;
    const pendingDrawing =
      pr && tool && pr.length >= (getTool(tool)?.minPoints ?? 2)
        ? ({
            id: "__pending",
            tool,
            color: data.drawColor,
            lineWidth: 1.5,
            points: pr,
            visible: true,
          } as Drawing)
        : null;
    const all = pendingDrawing
      ? [...storeDrawings, pendingDrawing]
      : storeDrawings;

    const liveOverrides = new Map<string, Drawing>();
    if (data.livePoints && data.livePoints.size > 0) {
      for (const drawing of storeDrawings) {
        if (data.livePoints.has(drawing.id)) {
          liveOverrides.set(drawing.id, drawing);
        }
      }
    }
    // Pending creation geometry is transient just like drag geometry. Keep the
    // committed scene index stable and inject the one preview object at query
    // time instead of rebuilding every tool's bounds on every pointer sample.
    if (pendingDrawing) liveOverrides.set(pendingDrawing.id, pendingDrawing);
    const canReuseSpatialIndex =
      liveOverrides.size > 0 &&
      !spatialInvalidated &&
      spatialDrawingsRef === data.drawings &&
      spatialCanvasW === cw &&
      spatialCanvasH === ch &&
      spatialHidden === data.drawingsHidden;
    let viewport: Drawing[];
    if (canReuseSpatialIndex) {
      viewport = spatialIndex.queryViewportWithOverrides(
        0,
        0,
        rect.width,
        rect.height,
        liveOverrides,
      );
    } else {
      // Index only committed drawings. Transient overrides are added by
      // queryViewportWithOverrides above, so their changing geometry cannot
      // invalidate the static scene index.
      spatialIndex.rebuild(storeDrawings, toX, toY);
      viewport = liveOverrides.size > 0
        ? spatialIndex.queryViewportWithOverrides(
            0,
            0,
            rect.width,
            rect.height,
            liveOverrides,
          )
        : spatialIndex.queryViewport(0, 0, rect.width, rect.height);
      spatialDrawingsRef = data.drawings;
      spatialCanvasW = cw;
      spatialCanvasH = ch;
      spatialHidden = data.drawingsHidden;
      spatialInvalidated = false;
    }
    // Projected tools can opt out when future-space coordinates collapse their
    // spatial bounds because the current time scale cannot represent them.
    const viewportIds = new Set(viewport.map((drawing) => drawing.id));
    for (const d of storeDrawings) {
      if (
        d.visible !== false &&
        getDrawingToolManifestEntry(d.tool).viewportCulling === "always-render" &&
        !viewportIds.has(d.id)
      ) {
        viewport.push(d);
        viewportIds.add(d.id);
      }
    }
    const sorted = [...viewport].sort(
      (a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0),
    );

    const dynamicIds = new Set<string>();
    if (data.draggingId) dynamicIds.add(data.draggingId);
    if (data.hoveredId) dynamicIds.add(data.hoveredId);
    if (data.livePoints) {
      for (const id of data.livePoints.keys()) dynamicIds.add(id);
    }
    if (pendingDrawing) dynamicIds.add(pendingDrawing.id);
    const partition = partitionStaticScene(sorted, dynamicIds);
    const interactionActive =
      data.draggingId !== null ||
      (data.livePoints?.size ?? 0) > 0 ||
      (m?.state === "Drawing" && m.anchors.length > 0);
    const viewportIsFollowing = viewportFollowUntil > performance.now();
    setAnchorBackground(data.anchorBackground);
    let frameCache: StaticSceneCache | null = null;
    if (interactionActive && !viewportIsFollowing) {
      const cacheInput: StaticSceneCacheInput = {
        drawingsHash: drawHash,
        drawingsHidden: data.drawingsHidden,
        selectedDrawingId: data.selectedDrawingId,
        selectedDrawingIds: data.selectedDrawingIds,
        selectedDrawingIdsHash: selectedHash,
        canvasW: cw,
        canvasH: ch,
        cssWidth: rect.width,
        cssHeight: rect.height,
        dpr,
        // Keep the raw projector value in the cache key. The render memo uses
        // a 60-second fallback for cheap equality, but adapters may distinguish
        // an explicit interval from an omitted one during an active drag.
        barIntervalSeconds: data.barIntervalSeconds,
        marketContext: data.marketContext,
        language: data.language,
        partition,
        sorted,
        sourceCanvas: canvas,
        projector,
      };
      if (
        !staticSceneCache ||
        !canReuseStaticSceneCache(staticSceneCache, cacheInput)
      ) {
        disposeStaticSceneCache(staticSceneCache);
        staticSceneCache = buildStaticSceneCache(cacheInput);
      }
      frameCache = staticSceneCache;
    } else {
      disposeStaticSceneCache(staticSceneCache);
      staticSceneCache = null;
    }

    let drawn = 0;
    for (const drawing of sorted) {
      if (drawing.visible !== false) drawn++;
    }
    const hovered = data.hoveredId
      ? sorted.find((d) => d.id === data.hoveredId && d.visible !== false)
      : null;
    if (frameCache) {
      const middleStart = frameCache.firstDynamicIndex;
      const middleEnd = frameCache.lastDynamicIndex + 1;
      if (frameCache.prefixCanvas) {
        compositeStaticLayer(g, frameCache.prefixCanvas);
      } else {
        paintDrawingRange(
          g,
          sorted,
          0,
          middleStart,
          projector,
          data.selectedDrawingId,
          data.selectedDrawingIds,
        );
      }
      paintDrawingRange(
        g,
        sorted,
        middleStart,
        middleEnd,
        projector,
        data.selectedDrawingId,
        data.selectedDrawingIds,
      );
      if (frameCache.suffixCanvas) {
        compositeStaticLayer(g, frameCache.suffixCanvas);
      } else {
        paintDrawingRange(
          g,
          sorted,
          middleEnd,
          sorted.length,
          projector,
          data.selectedDrawingId,
          data.selectedDrawingIds,
        );
      }
    } else {
      paintDrawingRange(
        g,
        sorted,
        0,
        sorted.length,
        projector,
        data.selectedDrawingId,
        data.selectedDrawingIds,
      );
    }

    if (!data.drawingsHidden) {
      paintSelectedAxisHighlights(
        g,
        data.axisHighlightDrawings ?? sorted,
        data.selectedDrawingId,
        data.selectedDrawingIds,
        projector,
      );
    }

    if (hovered && !data.draggingId && !data.drawingsHidden &&
      data.selectedDrawingId !== hovered.id && !data.selectedDrawingIds?.has(hovered.id)) {
      paintHoverAnchors(g, hovered, projector, data.hoveredAnchorIndex ?? -1);
    }

    const renderMs = performance.now() - t0;
    perf.recordFrame(renderMs, 0, drawn, all.length - drawn, all.length);

    if (viewportFollowUntil > performance.now()) {
      forceNext = true;
      dirty = true;
      schedule();
    }
  }

  function schedule() {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => render());
  }
  function markDirty(force = false, followViewport = false) {
    if (force) {
      forceNext = true;
      spatialInvalidated = true;
    }
    if (followViewport) {
      viewportFollowUntil = Math.max(
        viewportFollowUntil,
        performance.now() + VIEWPORT_FOLLOW_MS,
      );
    }
    dirty = true;
    schedule();
  }
  let unsubVersion: (() => void) | undefined;
  // Viewport changes (pan/zoom/resize) keep the drawing data identical but shift
  // every pixel mapping, so force a repaint that bypasses the data-only guard.
  if (onVersionChange) {
    unsubVersion = onVersionChange(() => markDirty(true, true));
  }
  schedule();
  return {
    markDirty,
    renderNow: () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = null;
      // The chart's actual paint replaces the input-level 450ms follow burst.
      // Reproject now, in the same frame as its candles and current-price tag.
      viewportFollowUntil = 0;
      forceNext = true;
      spatialInvalidated = true;
      render();
    },
    destroy: () => {
      unsubVersion?.();
      disposeStaticSceneCache(staticSceneCache);
      staticSceneCache = null;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    },
  };
}
