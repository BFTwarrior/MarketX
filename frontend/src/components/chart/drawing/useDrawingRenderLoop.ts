"use client";

import { useEffect } from "react";
import type { RefObject } from "react";
import { getDefaultStore } from "jotai";
import { candlesAtom } from "@/store/chartStore";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import { createPriceUnderlay } from "./renderer/priceUnderlay";
import { createRenderLoop } from "./renderer/CanvasRenderer";
import { subscribeChartRender } from "../chartRenderSync";
import { EMPTY_SELECTED_DRAWING_IDS } from "./drawingLayerGeometry";
import { reconcileDrawingLifecycle } from "./lifecycle/drawingLifecycle";
import {
  positionHitDataCoversEntry,
  resolvePositionHit,
} from "./tools/positionHitResolution";

import type { Drawing } from "@/types";

/**
 * Starts and tears down the drawing overlay's render loop.
 *
 * The loop itself lives in `renderer/CanvasRenderer` (`createRenderLoop`); this
 * hook is the lifecycle around it — wiring the current data readers into the
 * loop's callbacks, subscribing to native-paint and price-scale events, and
 * destroying everything on unmount.
 *
 * Extracted from `DrawingLayer.tsx`. The data is read through refs (`stateRef`,
 * `livePointsRef`, …) so the loop never restarts when a drawing changes; only
 * chart replacement restarts the loop.
 */

export type DrawingRenderLoopDeps = {
  canvasRef: RefObject<any>;
  ctxRef: RefObject<any>;
  drawingIdRef: RefObject<any>;
  hoveredIdRef: RefObject<any>;
  /** Hovered control-point index shared with the anchor renderer (TV halo). */
  hoveredAnchorIndexRef: RefObject<number>;
  /** Chart background used to fill anchors (theme dependent, read via ref so a
   *  theme switch repaints with the new fill instead of the captured one). */
  anchorBackgroundRef: RefObject<string>;
  livePointsRef: RefObject<any>;
  machineRef: RefObject<any>;
  markDirtyRef: RefObject<any>;
  stateRef: RefObject<any>;
  textEditSessionRef: RefObject<any>;
  ctx: any;
  toX: (time: number) => number | null;
  toY: (price: number) => number | null;
  applyTextEditOutcome: (outcome: any) => void;
  selectDrawing: (id: string | null) => void;
  updateDrawing: (arg: { id: string; patch: Partial<Drawing> }) => void;
};

export function useDrawingRenderLoop(deps: DrawingRenderLoopDeps) {
  const {
    canvasRef,
    ctxRef,
    drawingIdRef,
    hoveredIdRef,
    hoveredAnchorIndexRef,
    anchorBackgroundRef,
    livePointsRef,
    machineRef,
    markDirtyRef,
    stateRef,
    textEditSessionRef,
    ctx,
    toX,
    toY,
    applyTextEditOutcome,
    selectDrawing,
    updateDrawing,
  } = deps;

  useEffect(() => {
    if (!ctx) return;
    const underlay = createPriceUnderlay(ctx.chart, toX, toY);
    const loop = createRenderLoop({
      canvasRef,
      toX,
      toY,
      getData: () => {
        const editingDrawingId = textEditSessionRef.current?.drawingId;
        const legacyDrawings = stateRef.current.visibleDrawings;
        const renderDrawings = editingDrawingId
          ? legacyDrawings.map((drawing: Drawing) =>
              drawing.id === editingDrawingId
                ? { ...drawing, _textEditing: true }
                : drawing,
            )
          : legacyDrawings;
        return underlay.update({
          drawings: renderDrawings,
          axisHighlightDrawings: stateRef.current.visibleDrawings,
          drawingsHidden: stateRef.current.drawingsHidden,
          // The inline text editor is the active affordance. Suppress canvas
          // selection handles for its drawing so an empty Text placeholder does
          // not render a blue box beneath the input in compact multi panes.
          selectedDrawingId: editingDrawingId
            ? null
            : stateRef.current.selectedDrawingId,
          selectedDrawingIds: editingDrawingId
            ? EMPTY_SELECTED_DRAWING_IDS
            : stateRef.current.selectedDrawingIds,
          drawColor: stateRef.current.drawColor,
          activeTool: stateRef.current.activeTool,
          machine: machineRef.current,
          chartReady: !!ctxRef.current,
          livePoints: livePointsRef.current,
          draggingId: drawingIdRef.current,
          hoveredId: hoveredIdRef.current,
          hoveredAnchorIndex: hoveredAnchorIndexRef.current ?? -1,
          anchorBackground: anchorBackgroundRef.current,
          // Pane box only: the drawing canvas also covers the time-axis strip,
          // and TradingView's pane-relative handles are measured against the pane.
          paneHeight:
            ctxRef.current?.chart.panes()[0]?.getHTMLElement()?.getBoundingClientRect()
              .height,
          barIntervalSeconds: stateRef.current.barIntervalSeconds,
          marketContext: stateRef.current.marketContext,
          language: stateRef.current.language,
        });
      },
      onVersionChange: (cb) => {
        const c = ctxRef.current?.chart;
        if (!c) return () => {};
        const unsubscribeViewportEvents = subscribeChartRender(c, cb);
        const ro = new ResizeObserver(() => cb());
        const el = canvasRef.current?.parentElement;
        if (el) ro.observe(el);
        return () => {
          unsubscribeViewportEvents();
          ro.disconnect();
        };
      },
    });
    markDirtyRef.current = loop.markDirty;
    const unsubscribeNativePaint = subscribeChartRender(ctx.chart, loop.renderNow);
    // Position tools highlight their profit/risk zone once price reaches the
    // target / stop. Price changes don't touch any drawing-data signature, so
    // the render memo would skip the repaint — force one on each candle tick
    // (only when a long/short tool is present, to keep idle charts cheap).
    // Also detect TP/SL hits and persist tradeStatus so hard refreshes keep the
    // first resolved outcome even if the initial candle window is incomplete.
    // This subscription is non-React.
    const store = getDefaultStore();
    const unsubPrice = store.sub(candlesAtom, () => {
      const drawings = stateRef.current.drawings;
      const candles = store.get(candlesAtom);
      const lifecycle = reconcileDrawingLifecycle({
        drawings,
        samples: candles,
        draggingId: drawingIdRef.current,
        isEligible: (drawing) =>
          !drawing.execution &&
          getDrawingToolManifestEntry(drawing.tool).lifecycleExtension ===
          "position-resolution",
        resolveHit: resolvePositionHit,
        samplesCoverEntry: positionHitDataCoversEntry,
      });
      for (const update of lifecycle.updates) updateDrawing(update);
      if (lifecycle.hasEligible) loop.markDirty(true);
    });
    return () => {
      unsubPrice();
      unsubscribeNativePaint();
      loop.destroy();
      underlay.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx?.chart]);
}
