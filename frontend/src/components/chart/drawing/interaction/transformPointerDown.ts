import { getDefaultStore } from "jotai";
import type { Drawing, Point } from "@/types";
import { drawingChartIdAtom, drawingLayoutIdAtom } from "@/store/chart/chartAtoms";
import { drawingHitCursor } from "../renderer/controlPoints";
import { hitTest, type HitResult } from "../hittest/HitTestEngine";
import { DeleteDrawingCommand } from "../history/CommandManager";
import { getDrawingToolManifestEntry } from "../../../../types/drawingToolManifest";
import { TransformSession } from "./TransformSession";
import { createDrawingLivePreviewToken } from "./drawingLivePreview";
import { isOverCanvas, isOverDrawingUI } from "./pointerUtils";
import type { TransformPointerSessionRuntime } from "./transformPointerSessionRuntime";

export function pointerPixelsOption(
  event: PointerEvent | MouseEvent,
  canvas: HTMLCanvasElement | null | undefined,
): { pointerPixels?: { x: number; y: number } } {
  if (!canvas) return {};
  const rect = canvas.getBoundingClientRect();
  return {
    pointerPixels: { x: event.clientX - rect.left, y: event.clientY - rect.top },
  };
}

function eraseDrawingAtPointer(
  runtime: TransformPointerSessionRuntime,
  event: PointerEvent,
  state: any,
  point: Point,
): void {
  if (state.drawingsLocked || event.button !== 0) return;
  const drawing = runtime.eraseSessionRef.current.pick(state.drawings, point);
  if (!drawing || drawing.locked) return;
  event.preventDefault();
  event.stopPropagation();
  if (runtime.executeCommand) {
    runtime.executeCommand(
      new DeleteDrawingCommand(runtime.addDrawing, runtime.removeDrawing, drawing),
    );
  } else {
    runtime.removeDrawing(drawing.id);
  }
  runtime.selectDrawing(null);
  runtime.scheduleRedrawRef.current();
}

function beginTransformSession(
  runtime: TransformPointerSessionRuntime,
  event: PointerEvent,
  state: any,
  point: Point,
  outcome: any,
): void {
  event.preventDefault();
  event.stopPropagation();
  runtime.activePointerIdRef.current = event.pointerId;
  runtime.pointerClaimedRef.current = true;
  runtime.dragActiveRef.current = true;
  runtime.capturePointer(event, runtime.canvas);
  runtime.freezeChartRef.current?.(true);

  const session = new TransformSession({
    drawing: outcome.drawing,
    dragStart: point,
    anchorIndex: outcome.anchorIndex,
    mode: outcome.mode,
    selectedDrawings: outcome.selectedDrawings,
    adapterContext: state.adapterContext,
  });
  runtime.transformSessionRef.current = session;
  const previewToken = createDrawingLivePreviewToken();
  runtime.livePreviewSessionRef.current = previewToken;
  runtime.activeTransformPreviewTokenRef.current = previewToken;
  const store = getDefaultStore();
  runtime.livePreviewContextRef.current = {
    symbol: state.symbol,
    layoutId: store.get(drawingLayoutIdAtom),
    chartId: store.get(drawingChartIdAtom),
  };
  runtime.livePreviewOriginalsRef.current = new Map(
    [outcome.drawing, ...(outcome.selectedDrawings ?? [])].map((drawing: Drawing) => [
      drawing.id,
      drawing,
    ]),
  );
  runtime.originalGannRef.current = outcome.drawing.gann;
  runtime.originalResolvedTradeRef.current =
    outcome.drawing.tradeStatus === "tp_hit" || outcome.drawing.tradeStatus === "sl_hit"
      ? {
          drawingId: outcome.drawing.id,
          tradeStatus: outcome.drawing.tradeStatus,
          hitTime: outcome.drawing.hitTime,
          hitPrice: outcome.drawing.hitPrice,
        }
      : null;
  runtime.drawingIdRef.current = outcome.drawing.id;
  runtime.livePointsWorkRef.current.clear();
  runtime.livePointsRef.current = null;
  runtime.cancelHoverFrame();
  runtime.transition({
    state: outcome.mode === "move" ? "MovingDrawing" : "ResizingHandle",
    drawingId: outcome.drawing.id,
    drawingTool: outcome.drawing.tool,
    dragAnchor: outcome.anchorIndex,
    dragStart: point,
    dragOrig: session.primaryOriginal,
    multiDragOrig: new Map(session.multiOriginals),
  });
}

function applySelectionOutcomes(
  runtime: TransformPointerSessionRuntime,
  event: PointerEvent,
  state: any,
  point: Point,
  hit: HitResult | null,
  drawings: Drawing[],
): void {
  const selectedIds = new Set(
    [...state.selectedDrawingIds].filter((id) =>
      drawings.some((drawing: Drawing) => drawing.id === id),
    ),
  );
  const outcomes = runtime.selectionSessionRef.current.pointerDown({
    hit,
    clientX: event.clientX,
    clientY: event.clientY,
    timeStamp: event.timeStamp,
    button: event.button,
    toggleSelection: event.ctrlKey || event.metaKey,
    drawingsLocked: state.drawingsLocked,
    selectedDrawingIds: selectedIds,
    drawings,
  });

  for (const outcome of outcomes) {
    if (outcome.kind === "toggle") {
      runtime.toggleSelectDrawing(outcome.drawingId);
      continue;
    }
    if (outcome.kind === "select") {
      runtime.selectDrawing(outcome.drawingId);
      continue;
    }
    if (outcome.kind === "open-settings") {
      event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();
      runtime.suppressNativeDoubleClickUntilRef.current = event.timeStamp + 500;
      runtime.openDrawingSettingsRef.current?.(outcome.drawingId);
      return;
    }
    beginTransformSession(runtime, event, state, point, outcome);
  }
}

function handleSelectionPointerDown(
  runtime: TransformPointerSessionRuntime,
  event: PointerEvent,
  state: any,
  point: Point,
): void {
  const drawings = state.drawings.filter(() => true);
  const hit = hitTest(drawings, point, runtime.toX, runtime.toY, {
    selectedDrawingIds: state.selectedDrawingIds,
    pointerType: event.pointerType,
    paneHeight: state.paneHeight,
    ...pointerPixelsOption(event, runtime.canvas),
  });
  if (hit) event.stopPropagation();
  if (event.button === 0 && !event.ctrlKey && !event.metaKey) {
    const eligible = hit &&
      (hit.target === "body" || hit.anchorIndex === 0 || hit.anchorIndex === 1);
    runtime.setLineTextClickOwner(eligible ? hit.drawing.id : null);
  }
  runtime.setHovered(
    hit?.drawing.id ?? null,
    hit ? drawingHitCursor(hit.target === "body") : null,
    hit?.target === "body" ? -1 : hit?.anchorIndex ?? -1,
  );
  applySelectionOutcomes(runtime, event, state, point, hit, drawings);
}

export function createTransformPointerDownHandler(
  runtime: TransformPointerSessionRuntime,
): (event: PointerEvent) => void {
  return (event) => {
    if (runtime.machineRef.current.state !== "Idle" || runtime.activePointerIdRef.current != null) return;
    const state = runtime.getState();
    const mode = getDrawingToolManifestEntry(state.activeTool).modeInteraction;
    if (!mode || mode === "pass-through") return;
    if (isOverDrawingUI(event) || !isOverCanvas(event, runtime.canvas)) return;
    const point = runtime.fromEvent(event);
    if (!point || !state.ctxReady || mode === "zoom-in") return;
    if (mode === "erase") {
      eraseDrawingAtPointer(runtime, event, state, point);
      return;
    }
    handleSelectionPointerDown(runtime, event, state, point);
  };
}
