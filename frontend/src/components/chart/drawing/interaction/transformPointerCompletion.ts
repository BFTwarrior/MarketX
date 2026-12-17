import { hitTest } from "../hittest/HitTestEngine";
import { isOverCanvas, isOverDrawingUI } from "./pointerUtils";
import type { DrawingMoveChange } from "../history/CommandManager";
import type { TransformPointerSessionRuntime } from "./transformPointerSessionRuntime";

export interface TransformPointerCompletionHandlers {
  handleUp: (event: PointerEvent) => void;
  handleCancel: (event: PointerEvent) => void;
  handleContextMenu: (event: MouseEvent) => void;
  handleNativeDoubleClick: (event: MouseEvent) => void;
  blockChartEvent: (event: Event) => void;
}

function collectTransformChanges(
  runtime: TransformPointerSessionRuntime,
): DrawingMoveChange[] {
  const pointsByDrawing = runtime.livePointsRef.current;
  if (!pointsByDrawing || pointsByDrawing.size === 0) return [];
  const session = runtime.transformSessionRef.current;
  const changes: DrawingMoveChange[] = [];
  for (const [id, points] of pointsByDrawing) {
    const pendingGann = runtime.pendingGannRatioRef.current;
    const hasGannChange = pendingGann?.drawingId === id;
    if (!session?.hasChanged(id, points) && !hasGannChange) continue;
    const originalPoints = session?.originalPointsFor(id);
    if (!originalPoints) continue;
    const resolvedTrade = runtime.originalResolvedTradeRef.current?.drawingId === id
      ? runtime.originalResolvedTradeRef.current
      : null;
    changes.push({
      id,
      newPatch: {
        points,
        ...(hasGannChange ? { gann: pendingGann?.gann } : {}),
        ...(resolvedTrade
          ? { tradeStatus: undefined, hitTime: undefined, hitPrice: undefined }
          : {}),
      },
      oldPatch: {
        points: originalPoints,
        ...(hasGannChange ? { gann: runtime.originalGannRef.current } : {}),
        ...(resolvedTrade
          ? {
              tradeStatus: resolvedTrade.tradeStatus,
              hitTime: resolvedTrade.hitTime,
              hitPrice: resolvedTrade.hitPrice,
            }
          : {}),
      },
    });
  }
  return changes;
}

function finishTransformPointerUp(
  runtime: TransformPointerSessionRuntime,
  event: PointerEvent,
  machine: any,
): void {
  event.preventDefault();
  event.stopPropagation();
  runtime.dragMoves.flush(event);
  const changes = collectTransformChanges(runtime);
  if (changes.length > 0) runtime.commitMoves(changes);
  runtime.releaseCapture();
  runtime.livePointsRef.current = null;
  runtime.livePointsWorkRef.current.clear();
  runtime.drawingIdRef.current = null;
  if (machine.state === "MovingDrawing" && machine.dragAnchor < 0) {
    runtime.setHovered(machine.drawingId, "pointer");
  }
  runtime.resetTransformSession();
}

export function createTransformPointerUpHandler(
  runtime: TransformPointerSessionRuntime,
): (event: PointerEvent) => void {
  return (event) => {
    const machine = runtime.machineRef.current;
    const transforming = machine.state === "MovingDrawing" || machine.state === "ResizingHandle";
    const pointerMatches =
      runtime.activePointerIdRef.current == null ||
      event.pointerId === runtime.activePointerIdRef.current;
    if (transforming && !pointerMatches) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    runtime.dragActiveRef.current = false;
    if (transforming && pointerMatches) {
      finishTransformPointerUp(runtime, event, machine);
    }
  };
}

export function createTransformPointerCancelHandler(
  runtime: TransformPointerSessionRuntime,
): (event: PointerEvent) => void {
  return (event) => {
    const state = runtime.machineRef.current.state;
    if (state !== "MovingDrawing" && state !== "ResizingHandle") return;
    if (
      runtime.activePointerIdRef.current != null &&
      event.pointerId !== runtime.activePointerIdRef.current
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    runtime.dragMoves.cancel();
    runtime.setHovered(null, null);
    runtime.resetTransformSession();
  };
}

function openContextMenuForDrawing(
  runtime: TransformPointerSessionRuntime,
  event: MouseEvent,
  state: any,
): void {
  const point = runtime.fromEvent(event as unknown as PointerEvent);
  if (!point) return;
  const hit = hitTest(state.drawings, point, runtime.toX, runtime.toY, {
    selectedDrawingIds: state.selectedDrawingIds,
    pointerType: "mouse",
    paneHeight: state.paneHeight,
  });
  if (!hit) return;
  event.preventDefault();
  event.stopPropagation();
  runtime.setCtxMenu({ id: hit.drawing.id, x: event.clientX, y: event.clientY });
}

export function createTransformContextMenuHandler(
  runtime: TransformPointerSessionRuntime,
): (event: MouseEvent) => void {
  return (event) => {
    const machine = runtime.machineRef.current;
    const state = runtime.getState();
    if (isOverDrawingUI(event) || !isOverCanvas(event, runtime.canvas)) return;
    if (machine.state === "Drawing") {
      event.preventDefault();
      const session = runtime.creationSessionRef.current;
      if (session) runtime.applyCreationOutcome(session.finish());
      else runtime.resetTransformSession();
      return;
    }
    openContextMenuForDrawing(runtime, event, state);
  };
}

export function createTransformNativeDoubleClickHandler(
  runtime: TransformPointerSessionRuntime,
): (event: MouseEvent) => void {
  return (event) => {
    const suppressUntil = runtime.suppressNativeDoubleClickUntilRef.current;
    if (suppressUntil <= 0 || event.timeStamp > suppressUntil) return;
    runtime.suppressNativeDoubleClickUntilRef.current = 0;
    event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();
  };
}

export function createChartEventBlocker(
  runtime: TransformPointerSessionRuntime,
): (event: Event) => void {
  return (event) => {
    if (!runtime.dragActiveRef.current) return;
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();
  };
}

export function subscribeTransformPointerSession(
  runtime: TransformPointerSessionRuntime,
  handlers: TransformPointerCompletionHandlers & {
    handleDown: (event: PointerEvent) => void;
    handleMove: (event: PointerEvent) => void;
  },
): () => void {
  document.addEventListener("pointerdown", handlers.handleDown, true);
  document.addEventListener("pointermove", handlers.handleMove, true);
  document.addEventListener("pointerup", handlers.handleUp, true);
  document.addEventListener("pointercancel", handlers.handleCancel, true);
  document.addEventListener("pointerleave", handlers.handleUp, true);
  document.addEventListener("contextmenu", handlers.handleContextMenu, true);
  document.addEventListener("dblclick", handlers.handleNativeDoubleClick, true);
  document.addEventListener("mousedown", handlers.blockChartEvent, true);
  document.addEventListener("mousemove", handlers.blockChartEvent, true);
  document.addEventListener("wheel", handlers.blockChartEvent, true);
  document.addEventListener("touchstart", handlers.blockChartEvent, {
    capture: true,
    passive: false,
  });
  document.addEventListener("touchmove", handlers.blockChartEvent, {
    capture: true,
    passive: false,
  });
  return () => {
    document.removeEventListener("pointerdown", handlers.handleDown, true);
    document.removeEventListener("pointermove", handlers.handleMove, true);
    document.removeEventListener("pointerup", handlers.handleUp, true);
    document.removeEventListener("pointercancel", handlers.handleCancel, true);
    document.removeEventListener("pointerleave", handlers.handleUp, true);
    document.removeEventListener("contextmenu", handlers.handleContextMenu, true);
    document.removeEventListener("dblclick", handlers.handleNativeDoubleClick, true);
    document.removeEventListener("mousedown", handlers.blockChartEvent, true);
    document.removeEventListener("mousemove", handlers.blockChartEvent, true);
    document.removeEventListener("wheel", handlers.blockChartEvent, true);
    document.removeEventListener("touchstart", handlers.blockChartEvent, true);
    document.removeEventListener("touchmove", handlers.blockChartEvent, true);
    runtime.dragMoves.cancel();
    if (runtime.dragMoveCoalescerRef.current === runtime.dragMoves) {
      runtime.dragMoveCoalescerRef.current = null;
    }
    runtime.cancelHoverFrame();
    if (runtime.activeTransformPreviewTokenRef.current !== null) {
      runtime.resetTransformSession();
    }
  };
}
