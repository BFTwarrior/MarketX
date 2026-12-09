"use client";

import { getDefaultStore } from "jotai";
import type { RefObject } from "react";
import type { Candle, Drawing, Point, Timeframe } from "@/types";
import {
  activeToolAtom,
  candlesAtom,
  drawingsAtom,
  selectedDrawingIdAtom,
  selectedDrawingIdsAtom,
  timeframeAtom,
} from "@/store/chart/chartAtoms";
import { workspaceReadyAtom } from "@/store/authStore";
import { getTool } from "./tools/ToolRegistry";
import { runDrawingAdapterContractAudit } from "./testing/adapterContractAudit";
import { snapPointToOhlc } from "./interaction/OhlcMagnetSnap";
import { isDrawingVisibleAtTimeframe } from "./visibility/drawingIntervalVisibility";
import type { DrawingInteractionTestHarness } from "./testing/testHarnessTypes";

/**
 * The `window.__drawingInteractionTest` harness, mounted only outside production.
 *
 * Extracted from `DrawingLayer` because it is ~190 lines of *test surface*, not
 * app behaviour: it never runs in a production build, and every assertion the
 * browser suite makes about drawings goes through it. Keeping it in its own
 * module means the component body reads as rendering + orchestration, and the
 * harness can be extended without touching component code.
 *
 * The injected `deps` are the handful of live handles the harness must observe
 * (canvas, projector, interaction state); everything else it reads straight from
 * the jotai store, exactly as before.
 */

export type DrawingLayerHarnessDeps = {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  ctxRef: RefObject<{
    chart: {
      panes: () => { getHTMLElement: () => HTMLElement | null }[];
    };
    candles: Candle[];
    version: number;
  } | null>;
  stateRef: RefObject<{
    visibleDrawings: Drawing[];
    candles: Candle[];
  }>;
  machineRef: RefObject<{ state: string } | null>;
  commandManager: {
    canUndo: boolean;
    canRedo: boolean;
    lastUndoLabel: string | null;
  };
  toX: (time: number) => number | null;
  toY: (price: number) => number | null;
  fromEvent: (event: PointerEvent) => Point | null;
  removeDrawing: (id: string) => void;
  selectDrawing: (id: string | null) => void;
  reset: () => void;
  applyActiveTool: (tool: Drawing["tool"]) => unknown;
  applySymbol: (symbol: string) => unknown;
  // jotai setter for timeframeAtom; callable form keeps the harness decoupled
  applyTimeframe: (timeframe: Timeframe) => unknown;
};

declare global {
  interface Window {
    __drawingInteractionTest?: DrawingInteractionTestHarness;
  }
}

/** Installs the harness and returns its uninstall function. */
export function installDrawingLayerTestHarness(
  deps: DrawingLayerHarnessDeps,
): () => void {
  const {
    canvasRef, ctxRef, stateRef, machineRef, commandManager,
    toX, toY, fromEvent, removeDrawing, selectDrawing, reset,
    applyActiveTool, applySymbol, applyTimeframe,
  } = deps;

  window.__drawingInteractionTest = {
    snapshot: () => {
      const rect = canvasRef.current?.getBoundingClientRect();
      const store = getDefaultStore();
      const currentDrawings = store.get(drawingsAtom);
      const currentTimeframe = store.get(timeframeAtom);
      const currentVisibleDrawings = currentDrawings.filter((drawing) =>
        isDrawingVisibleAtTimeframe(drawing, currentTimeframe),
      );
      return {
        drawings: structuredClone(currentDrawings),
        activeTool: store.get(activeToolAtom),
        selectedDrawingId: store.get(selectedDrawingIdAtom),
        selectedDrawingIds: [...store.get(selectedDrawingIdsAtom)],
        visibleDrawingIds: currentVisibleDrawings.map((drawing) => drawing.id),
        machineState: machineRef.current?.state ?? "Idle",
        history: {
          canUndo: commandManager.canUndo,
          canRedo: commandManager.canRedo,
          lastUndoLabel: commandManager.lastUndoLabel,
        },
        canvas: rect
          ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
          : { x: 0, y: 0, width: 0, height: 0 },
      };
    },
    auditAdapters: () => {
      const canvas = document.createElement("canvas");
      canvas.width = 800;
      canvas.height = 600;
      return runDrawingAdapterContractAudit(canvas);
    },
    projectDrawing: (id) => {
      const drawing = getDefaultStore()
        .get(drawingsAtom)
        .find((item) => item.id === id);
      if (!drawing) return null;
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const projected = drawing.points.map((point) => ({
        x: toX(point.time),
        y: toY(point.price),
      }));
      if (projected.some((point) => point.x == null || point.y == null)) return null;
      return projected.map((point) => ({
        x: point.x! + rect.left,
        y: point.y! + rect.top,
      }));
    },
    inspectClientPoint: (x, y) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      const element = document.elementFromPoint(x, y) as HTMLElement | null;
      if (!rect) {
        return {
          insideCanvas: false,
          overDrawingUi: false,
          target: element?.tagName ?? null,
          hits: [],
        };
      }
      const localX = x - rect.left;
      const localY = y - rect.top;
      // Pane box (no time-axis strip), matching what the renderer and the live
      // pointer path pass as `paneHeight` for pane-relative handles.
      const paneHeight =
        ctxRef.current?.chart.panes()[0]?.getHTMLElement()?.getBoundingClientRect()
          .height;
      const viewport = paneHeight != null ? { height: paneHeight } : undefined;
      const hits = stateRef.current.visibleDrawings.flatMap((drawing) =>
        (getTool(drawing.tool)?.hitTest(
          drawing,
          localX,
          localY,
          toX,
          toY,
          viewport,
        ) ?? []).map((hit) => ({
          id: drawing.id,
          target: hit.target,
          anchorIndex: hit.anchorIndex,
          distance: hit.distance,
        })),
      );
      return {
        insideCanvas:
          x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom,
        overDrawingUi: Boolean(
          element?.closest?.("[data-drawing-toolbar],[data-chart-ui]"),
        ),
        target: element
          ? `${element.tagName.toLowerCase()}.${element.className}`
          : null,
        hits,
      };
    },
    magnetPointsAtClient: (x, y) => {
      const raw = fromEvent(new PointerEvent("pointermove", {
        clientX: x,
        clientY: y,
      }));
      return {
        raw,
        strong: raw
          ? snapPointToOhlc({
            point: raw,
            candles: stateRef.current.candles,
            mode: "strong",
            toX,
            toY,
          }).point
          : null,
      };
    },
    clear: async () => {
      for (const drawing of getDefaultStore().get(drawingsAtom)) {
        removeDrawing(drawing.id);
      }
      selectDrawing(null);
      reset();
      applyActiveTool("crosshair");
      // The harness is a transactional test boundary. Its globals can mount
      // before fixture candles have reached the chart/time scale; clicks in
      // that window project to null and snapshot tools capture empty data.
      // Font/sidebar layout can also shift the canvas after candle hydration,
      // so require a short run of identical paintable frames rather than a
      // fixed sleep.
      await document.fonts?.ready;
      const deadline = performance.now() + 5_000;
      let previousFrameSignature = "";
      let stableFrames = 0;
      while (performance.now() < deadline && stableFrames < 8) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const candles =
          ctxRef.current?.candles ?? getDefaultStore().get(candlesAtom);
        const rect = canvasRef.current?.getBoundingClientRect();
        const mainPaneRect =
          ctxRef.current?.chart.panes()[0]?.getHTMLElement()?.getBoundingClientRect();
        const projectedCenter = mainPaneRect
          ? fromEvent(new PointerEvent("pointermove", {
              clientX: mainPaneRect.left + mainPaneRect.width / 2,
              clientY: mainPaneRect.top + mainPaneRect.height / 2,
            }))
          : null;
        const candleSignature = candles.length >= 2
          ? `${candles.length}:${candles[0].time}:${candles[candles.length - 1].time}`
          : "";
        const ready =
          getDefaultStore().get(workspaceReadyAtom) &&
          !!ctxRef.current &&
          !!rect &&
          rect.width > 0 &&
          rect.height > 0 &&
          !!projectedCenter &&
          candleSignature.length > 0;
        const frameSignature = ready
          ? [
              candleSignature,
              rect.x.toFixed(1),
              rect.y.toFixed(1),
              rect.width.toFixed(1),
              rect.height.toFixed(1),
              ctxRef.current?.version ?? 0,
            ].join(":")
          : "";
        stableFrames = ready && frameSignature === previousFrameSignature
          ? stableFrames + 1
          : 0;
        previousFrameSignature = frameSignature;
      }
      if (stableFrames < 8) {
        const chartSnapshot = window.__chartInteractionTest?.snapshot();
        const currentCandles =
          ctxRef.current?.candles ?? getDefaultStore().get(candlesAtom);
        throw new Error(
          [
            "Drawing interaction fixture did not reach a paintable viewport",
            `candles=${currentCandles.length}`,
            `canvas=${JSON.stringify(canvasRef.current?.getBoundingClientRect().toJSON() ?? null)}`,
            `visibleRange=${JSON.stringify(chartSnapshot?.visibleTimeRange ?? null)}`,
            `logicalRange=${JSON.stringify(chartSnapshot?.viewport.logicalRange ?? null)}`,
          ].join("; "),
        );
      }
    },
    changeSymbol: (nextSymbol) => applySymbol(nextSymbol),
    changeTimeframe: (nextTimeframe) => applyTimeframe(nextTimeframe),
  };

  return () => {
    delete window.__drawingInteractionTest;
  };
}
