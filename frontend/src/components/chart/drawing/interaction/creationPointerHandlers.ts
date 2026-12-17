import { PointerFrameCoalescer } from "./PointerFrameCoalescer";
import { getDrawingToolManifestEntry } from "../../../../types/drawingToolManifest";
import { constrainGannAnchor } from "../tools/plugins/gannGeometry";
import { constrainPointTo45Degrees } from "../tools/plugins/lineGeometry";
import { resolveDrawingCreationDefaults } from "../settings/drawingToolPreferences";
import { resolveGannConfig } from "../../../../types";
import {
  advanceCreationDrag,
  createCreationDragState,
} from "./CreationGesture";
import {
  coalescedPointerSamples,
  isOverCanvas,
  isOverDrawingUI,
  latestPointerSample,
  shouldRecordContinuousPoint,
  withPointerPressure,
} from "./pointerUtils";
import { CreationSession } from "./CreationSession";
import type { CreationSessionOutcome } from "./CreationSession";
import type { Point } from "@/types";
import type { CreationPointerSessionOptions } from "./useCreationPointerSession";

type MutableValueRef<T> = { current: T };
type TextPlacementRef = MutableValueRef<CreationPointerSessionOptions["onTextPlace"]>;

interface CreationPointerRuntime extends CreationPointerSessionOptions {
  canvas: HTMLCanvasElement;
  onTextPlaceRef: TextPlacementRef;
  creationMoves: PointerFrameCoalescer<PointerEvent>;
  applyCreationMove: (event: PointerEvent) => void;
}

export function createApplyCreationMove(
  options: CreationPointerSessionOptions,
): (event: PointerEvent) => void {
  return (event) => {
    if (options.machineRef.current.state !== "Drawing") return;
    const session = options.creationSessionRef.current;
    const raw = options.fromEvent(event);
    const rawPoint = raw ? withPointerPressure(raw, event) : null;
    if (!session || !rawPoint) return;
    let point = session.definition.magnetEligible
      ? options.snapPointRef.current?.(rawPoint, session.tool, event) ?? rawPoint
      : rawPoint;
    if (
      session.definition.gannScaleConstraint &&
      session.definition.gannFamily &&
      session.points[0]
    ) {
      const current = options.getState();
      const defaults = resolveDrawingCreationDefaults(
        session.tool,
        current.drawingToolPreferences.toolDefaults[session.tool],
        current.drawColor,
      );
      const config = resolveGannConfig(defaults.gann, session.definition.gannFamily);
      if (config.scaleLock) {
        point = constrainGannAnchor(
          session.points[0], point, config.priceBarRatio, current.adapterContext,
        );
      }
    }
    if (
      event.shiftKey &&
      session.definition.angleConstraint === "45-degree" &&
      session.points[0]
    ) {
      point = constrainPointTo45Degrees(session.points[0], point, options.toX, options.toY);
    }
    options.applyCreationOutcome(session.pointerMove(point));
  };
}

function handleTextToolPlacement(
  runtime: CreationPointerRuntime,
  event: PointerEvent,
  state: any,
  point: Point,
): boolean {
  if (getDrawingToolManifestEntry(state.activeTool).overlayExtension !== "text-editor") {
    return false;
  }
  runtime.onTextPlaceRef.current?.(state.activeTool, point, state.drawColor);
  runtime.reset();
  if (!state.drawingToolPreferences.keepDrawing) runtime.setActiveTool("crosshair");
  return true;
}

function startCreationSession(
  runtime: CreationPointerRuntime,
  event: PointerEvent,
  state: any,
  definition: ReturnType<typeof getDrawingToolManifestEntry>,
  point: Point,
): void {
  let session = runtime.creationSessionRef.current;
  if (!session || session.tool !== state.activeTool) {
    session = new CreationSession(state.activeTool);
    runtime.creationSessionRef.current = session;
  }
  let adjustedPoint = point;
  if (definition.gannScaleConstraint && definition.gannFamily && session.points[0]) {
    const defaults = resolveDrawingCreationDefaults(
      state.activeTool,
      state.drawingToolPreferences.toolDefaults[state.activeTool],
      state.drawColor,
    );
    const config = resolveGannConfig(defaults.gann, definition.gannFamily);
    if (config.scaleLock) {
      adjustedPoint = constrainGannAnchor(
        session.points[0],
        adjustedPoint,
        config.priceBarRatio,
        state.adapterContext,
      );
    }
  }
  if (event.shiftKey && definition.angleConstraint === "45-degree" && session.points[0]) {
    adjustedPoint = constrainPointTo45Degrees(session.points[0], adjustedPoint, runtime.toX, runtime.toY);
  }
  const canDragCreate =
    definition.creationMode === "pointer-continuous" ||
    (definition.creationMode === "two-point" && session.points.length === 0);
  if (canDragCreate) {
    runtime.dragActiveRef.current = true;
    runtime.freezeChartRef.current?.(true);
    if (definition.creationMode === "two-point") {
      runtime.creationDragRef.current = createCreationDragState(
        event.pointerId,
        event.clientX,
        event.clientY,
      );
    }
  }
  const outcome = session.pointerDown({
    point: adjustedPoint,
    clientX: event.clientX,
    clientY: event.clientY,
    timeStamp: event.timeStamp,
  });
  if (outcome.kind === "commit") {
    runtime.creationReleaseGuardRef.current = event.pointerId;
  }
  runtime.applyCreationOutcome(outcome);
}

export function createCreationPointerDownHandler(
  runtime: CreationPointerRuntime,
): (event: PointerEvent) => void {
  return (event) => {
    if (runtime.creationReleaseGuardRef.current != null) return;
    if (isOverDrawingUI(event) || !isOverCanvas(event, runtime.canvas) || event.button > 0) return;
    const state = runtime.getState();
    const definition = getDrawingToolManifestEntry(state.activeTool);
    if (!definition.persistent) return;
    runtime.previousActiveToolRef.current = state.activeTool;
    runtime.previousCancellationKeyRef.current = runtime.cancellationKeyRef.current;
    const machine = runtime.machineRef.current;
    if (machine.state !== "Idle" && machine.state !== "Drawing") return;
    const raw = runtime.fromEvent(event);
    const point = raw ? withPointerPressure(raw, event) : null;
    if (!point || !state.ctxReady) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    runtime.capturePointer(event, runtime.canvas);
    runtime.activePointerIdRef.current = event.pointerId;
    runtime.pointerClaimedRef.current = true;
    const adjustedPoint = definition.magnetEligible
      ? runtime.snapPointRef.current?.(point, state.activeTool, event) ?? point
      : point;
    if (handleTextToolPlacement(runtime, event, state, adjustedPoint)) return;
    startCreationSession(runtime, event, state, definition, adjustedPoint);
  };
}

export function createCreationPointerMoveHandler(
  runtime: CreationPointerRuntime,
): (event: PointerEvent) => void {
  return (event) => {
    if (runtime.creationReleaseGuardRef.current != null) return;
    if (runtime.machineRef.current.state !== "Drawing") return;
    const session = runtime.creationSessionRef.current;
    if (!session) return;
    const dragState = runtime.creationDragRef.current;
    if (
      session.definition.creationMode === "two-point" &&
      dragState &&
      dragState.pointerId === event.pointerId
    ) {
      const advanced = advanceCreationDrag(dragState, event);
      if (advanced !== dragState) runtime.creationDragRef.current = advanced;
      if (advanced.dragged) {
        runtime.dragActiveRef.current = true;
        runtime.freezeChartRef.current?.(true);
        event.preventDefault();
        event.stopPropagation();
      }
    }
    if (!isOverCanvas(event, runtime.canvas)) return;
    if (session.definition.creationMode !== "pointer-continuous") {
      runtime.creationMoves.push(latestPointerSample(event));
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const accepted: Point[] = [];
    let previous = session.points[session.points.length - 1];
    for (const sample of coalescedPointerSamples(event)) {
      const raw = runtime.fromEvent(sample);
      const rawPoint = raw ? withPointerPressure(raw, sample) : null;
      if (!rawPoint) continue;
      const point = session.definition.magnetEligible
        ? runtime.snapPointRef.current?.(rawPoint, session.tool, sample) ?? rawPoint
        : rawPoint;
      if (!shouldRecordContinuousPoint(previous, point, runtime.toX, runtime.toY)) continue;
      accepted.push(point);
      previous = point;
    }
    if (accepted.length > 0) {
      runtime.applyCreationOutcome(session.pointerMoveBatch(accepted));
    }
  };
}

function finishTwoPointDrag(
  runtime: CreationPointerRuntime,
  event: PointerEvent,
  session: CreationSession,
): void {
  event.preventDefault();
  event.stopImmediatePropagation();
  runtime.creationMoves.cancel();
  runtime.applyCreationMove(event);
  const anchors = runtime.machineRef.current.anchors;
  const finalPoint = anchors[anchors.length - 1];
  if (finalPoint) runtime.applyCreationOutcome(session.pointerUp(finalPoint, true));
  else runtime.reset();
}

function releaseStationaryTwoPointClick(
  runtime: CreationPointerRuntime,
  event: PointerEvent,
  samePointer: boolean,
): void {
  if (!samePointer) return;
  event.preventDefault();
  event.stopPropagation();
  runtime.releaseCapture();
  runtime.pointerClaimedRef.current = false;
  runtime.dragActiveRef.current = false;
  runtime.freezeChartRef.current?.(false);
  runtime.creationDragRef.current = null;
}

export function createCreationPointerUpHandler(
  runtime: CreationPointerRuntime,
): (event: PointerEvent) => void {
  return (event) => {
    if (runtime.creationReleaseGuardRef.current === event.pointerId) {
      runtime.creationReleaseGuardRef.current = null;
      return;
    }
    if (runtime.machineRef.current.state !== "Drawing") return;
    const session = runtime.creationSessionRef.current;
    if (!session) return;
    const dragState = runtime.creationDragRef.current;
    const samePointer =
      dragState?.pointerId === event.pointerId ||
      runtime.activePointerIdRef.current == null ||
      runtime.activePointerIdRef.current === event.pointerId;
    if (
      session.definition.creationMode === "two-point" &&
      dragState?.dragged &&
      samePointer
    ) {
      finishTwoPointDrag(runtime, event, session);
      return;
    }
    if (session.definition.creationMode !== "pointer-continuous") {
      releaseStationaryTwoPointClick(runtime, event, samePointer);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const raw = runtime.fromEvent(event);
    const rawPoint = raw ? withPointerPressure(raw, event) : null;
    const point = rawPoint && session.definition.magnetEligible
      ? runtime.snapPointRef.current?.(rawPoint, session.tool, event) ?? rawPoint
      : rawPoint;
    const previous = session.points[session.points.length - 1];
    const accept = !!point && shouldRecordContinuousPoint(previous, point, runtime.toX, runtime.toY);
    runtime.applyCreationOutcome(session.pointerUp(point ?? undefined, accept));
  };
}

export function createCreationPointerCancelHandler(
  runtime: CreationPointerRuntime,
): () => void {
  return () => {
    runtime.creationReleaseGuardRef.current = null;
    if (runtime.machineRef.current.state !== "Drawing") return;
    const session = runtime.creationSessionRef.current;
    if (session) runtime.applyCreationOutcome(session.cancel());
    else runtime.reset();
  };
}

export function createCreationPointerRuntime(
  options: CreationPointerSessionOptions,
  canvas: HTMLCanvasElement,
  onTextPlaceRef: TextPlacementRef,
): CreationPointerRuntime {
  const applyCreationMove = createApplyCreationMove(options);
  return {
    ...options,
    canvas,
    onTextPlaceRef,
    creationMoves: new PointerFrameCoalescer<PointerEvent>(applyCreationMove),
    applyCreationMove,
  };
}
