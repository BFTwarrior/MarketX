"use client";

import { useEffect, useRef } from "react";
import { PointerFrameCoalescer } from "./PointerFrameCoalescer";
import { finishCreationOnTeardown } from "./creationTeardown";
import { getDrawingToolManifestEntry } from "../../../../types/drawingToolManifest";
import { constrainGannAnchor } from "../tools/plugins/gannGeometry";
import { constrainPointTo45Degrees } from "../tools/plugins/lineGeometry";
import { resolveDrawingCreationDefaults } from "../settings/drawingToolPreferences";
import { resolveGannConfig } from "../../../../types";
import type { RefObject } from "react";
import {
  advanceCreationDrag,
  createCreationDragState,
  type CreationDragState,
} from "./CreationGesture";
import {
  CreationSession,
  type CreationSessionOutcome,
} from "./CreationSession";
import {
  coalescedPointerSamples,
  isOverCanvas,
  isOverDrawingUI,
  latestPointerSample,
  shouldRecordContinuousPoint,
  withPointerPressure,
} from "./pointerUtils";
import type { DrawingTool, Point } from "@/types";
import type { Machine } from "./machine";

/**
 * The creation pointer session: every pointer event that happens while the user
 * is placing a new drawing (down → move → up → cancel), including the coalesced
 * sample handling and the release guard that stops the click that followed a
 * creation from also reaching the chart.
 *
 * Extracted from `useDrawingInteractionManager`, whose body was a single
 * 510-line effect plus this 276-line one. Both effects subscribe to the same
 * canvas with different guards, so they belong in one place each — this file is
 * "while creating", the transform file is "while editing".
 *
 * These are the hook's own refs (not refs from an argument), so writing
 * `.current` here is fine — no React Compiler immutability concern.
 */

export type CreationPointerSessionOptions = {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  fromEvent: (e: PointerEvent) => Point | null;
  /**
   * The manager's state reader. Typed loosely on purpose: mirroring the full
   * shape here would either duplicate twenty fields or import the manager back
   * into this file and create a cycle.
   */
  getState: () => any;
  toX: (time: number) => number | null;
  toY: (price: number) => number | null;
  setActiveTool: (tool: DrawingTool) => void;
  onTextPlace?: (tool: DrawingTool, point: Point, color: string) => void;
  machineRef: RefObject<Machine>;
  creationSessionRef: RefObject<CreationSession | null>;
  creationDragRef: RefObject<CreationDragState | null>;
  creationMoveCoalescerRef: RefObject<PointerFrameCoalescer<PointerEvent> | null>;
  creationReleaseGuardRef: RefObject<number | null>;
  activePointerIdRef: RefObject<number | null>;
  pointerClaimedRef: RefObject<boolean>;
  dragActiveRef: RefObject<boolean>;
  freezeChartRef: RefObject<((busy: boolean) => void) | undefined>;
  snapPointRef: RefObject<((point: Point, tool: DrawingTool, event: PointerEvent) => Point) | undefined>;
  previousActiveToolRef: RefObject<DrawingTool>;
  previousCancellationKeyRef: RefObject<string | undefined>;
  cancellationKeyRef: RefObject<string | undefined>;
  shouldDelegateToolRef: RefObject<((tool: DrawingTool) => boolean | undefined) | undefined>;
  reset: () => void;
  applyCreationOutcome: (outcome: CreationSessionOutcome) => void;
  capturePointer: (event: PointerEvent, fallback: Element) => void;
  releaseCapture: () => void;
};

export function useCreationPointerSession(options: CreationPointerSessionOptions) {
  const {
    canvasRef, fromEvent, getState, toX, toY, setActiveTool, onTextPlace, machineRef, creationSessionRef, creationDragRef,
    creationMoveCoalescerRef, creationReleaseGuardRef, activePointerIdRef,
    pointerClaimedRef, dragActiveRef, freezeChartRef, snapPointRef,
    previousActiveToolRef, previousCancellationKeyRef, cancellationKeyRef,
    shouldDelegateToolRef, reset, applyCreationOutcome, capturePointer, releaseCapture,
  } = options;

  // The pointer listeners below are attached once with an empty dependency list,
  // so anything they close over stays frozen at mount time. `onTextPlace` is a
  // React callback that is rebuilt whenever the tool defaults or draw colour
  // change, and reading it directly from the effect closure meant a text
  // drawing created after changing those settings still used the values from
  // the moment the chart mounted. Keeping it in a ref keeps the listener stable
  // while the call it makes follows the latest render.
  const onTextPlaceRef = useRef(onTextPlace);
  useEffect(() => {
    onTextPlaceRef.current = onTextPlace;
  });

  useEffect(() => {

    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleDown = (event: PointerEvent) => {
      if (creationReleaseGuardRef.current != null) return;
      if (isOverDrawingUI(event) || !isOverCanvas(event, canvas) || event.button > 0) return;
      // Keep this listener mounted across tool switches. Jotai updates the
      // active tool synchronously, while a React effect keyed by activeTool can
      // run one frame later; conditionally attaching here used to drop the
      // first fast mouse/touch tap after selecting a drawing tool.
      const current = getState();
      const definition = getDrawingToolManifestEntry(current.activeTool);
      if (!definition.persistent) return;
      if (shouldDelegateToolRef.current?.(current.activeTool)) return;
      // A render caused by the toolbar/symbol update may have committed while
      // its reconciliation layout effect is still queued. This pointer belongs
      // to the values visible now, so acknowledge them before transitioning;
      // later genuine tool/symbol changes still cancel the active session.
      previousActiveToolRef.current = current.activeTool;
      previousCancellationKeyRef.current = cancellationKeyRef.current;
      const currentMachine = machineRef.current;
      if (currentMachine.state !== "Idle" && currentMachine.state !== "Drawing") return;
      const raw = fromEvent(event);
      const rawPoint = raw ? withPointerPressure(raw, event) : null;
      if (!rawPoint || !current.ctxReady) return;

      event.preventDefault();
      event.stopPropagation();
      // Drawing and cursor handlers are both capture listeners on `document`.
      // A commit can synchronously reset to Cursor and add/select the drawing;
      // without stopping sibling listeners, this same pointerdown immediately
      // starts a phantom resize/move on the newly-created object.
      event.stopImmediatePropagation();
      capturePointer(event, canvas);
      activePointerIdRef.current = event.pointerId;
      pointerClaimedRef.current = true;

      let point = definition.magnetEligible
        ? snapPointRef.current?.(rawPoint, current.activeTool, event) ?? rawPoint
        : rawPoint;
      if (definition.overlayExtension === "text-editor") {
        onTextPlaceRef.current?.(current.activeTool, point, current.drawColor);
        reset();
        if (!current.drawingToolPreferences.keepDrawing) setActiveTool("crosshair");
        return;
      }

      let session = creationSessionRef.current;
      if (!session || session.tool !== current.activeTool) {
        session = new CreationSession(current.activeTool);
        creationSessionRef.current = session;
      }
      if (definition.gannScaleConstraint && definition.gannFamily && session.points[0]) {
        const defaults = resolveDrawingCreationDefaults(
          current.activeTool,
          current.drawingToolPreferences.toolDefaults[current.activeTool],
          current.drawColor,
        );
        const config = resolveGannConfig(defaults.gann, definition.gannFamily);
        if (config.scaleLock) {
          point = constrainGannAnchor(
            session.points[0],
            point,
            config.priceBarRatio,
            current.adapterContext,
          );
        }
      }
      if (event.shiftKey && definition.angleConstraint === "45-degree" && session.points[0]) {
        point = constrainPointTo45Degrees(session.points[0], point, toX, toY);
      }
      const canDragCreate =
        definition.creationMode === "pointer-continuous" ||
        (definition.creationMode === "two-point" && session.points.length === 0);
      if (canDragCreate) {
        dragActiveRef.current = true;
        freezeChartRef.current?.(true);
        if (definition.creationMode === "two-point") {
          creationDragRef.current = createCreationDragState(
            event.pointerId,
            event.clientX,
            event.clientY,
          );
        }
      }
      const downOutcome = session.pointerDown({
        point,
        clientX: event.clientX,
        clientY: event.clientY,
        timeStamp: event.timeStamp,
      });
      if (downOutcome.kind === "commit") {
        creationReleaseGuardRef.current = event.pointerId;
      }
      applyCreationOutcome(downOutcome);
    };

    const applyCreationMove = (event: PointerEvent) => {
      if (machineRef.current.state !== "Drawing") return;
      const session = creationSessionRef.current;
      const raw = fromEvent(event);
      const rawPoint = raw ? withPointerPressure(raw, event) : null;
      if (!session || !rawPoint) return;
      let point = session.definition.magnetEligible
        ? snapPointRef.current?.(rawPoint, session.tool, event) ?? rawPoint
        : rawPoint;
      if (
        session.definition.gannScaleConstraint &&
        session.definition.gannFamily &&
        session.points[0]
      ) {
        const current = getState();
        const defaults = resolveDrawingCreationDefaults(
          session.tool,
          current.drawingToolPreferences.toolDefaults[session.tool],
          current.drawColor,
        );
        const config = resolveGannConfig(defaults.gann, session.definition.gannFamily);
        if (config.scaleLock) {
          point = constrainGannAnchor(
            session.points[0],
            point,
            config.priceBarRatio,
            current.adapterContext,
          );
        }
      }
      if (event.shiftKey && session.definition.angleConstraint === "45-degree" && session.points[0]) {
        point = constrainPointTo45Degrees(session.points[0], point, toX, toY);
      }
      applyCreationOutcome(session.pointerMove(point));
    };
    const creationMoves = new PointerFrameCoalescer<PointerEvent>(applyCreationMove);
    creationMoveCoalescerRef.current = creationMoves;

    const handleMove = (event: PointerEvent) => {
      if (creationReleaseGuardRef.current != null) return;
      if (machineRef.current.state !== "Drawing") return;
      const session = creationSessionRef.current;
      if (!session) return;
      const dragState = creationDragRef.current;
      if (
        session.definition.creationMode === "two-point" &&
        dragState &&
        dragState.pointerId === event.pointerId
      ) {
        const advancedDragState = advanceCreationDrag(dragState, event);
        if (advancedDragState !== dragState) {
          creationDragRef.current = advancedDragState;
        }
        if (advancedDragState.dragged) {
          dragActiveRef.current = true;
          freezeChartRef.current?.(true);
          event.preventDefault();
          event.stopPropagation();
        }
      }
      if (!isOverCanvas(event, canvas)) return;
      if (session.definition.creationMode !== "pointer-continuous") {
        creationMoves.push(latestPointerSample(event));
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      const accepted: Point[] = [];
      let previous = session.points[session.points.length - 1];
      for (const sample of coalescedPointerSamples(event)) {
        const raw = fromEvent(sample);
        const rawPoint = raw ? withPointerPressure(raw, sample) : null;
        if (!rawPoint) continue;
        const point = session.definition.magnetEligible
          ? snapPointRef.current?.(rawPoint, session.tool, sample) ?? rawPoint
          : rawPoint;
        if (!shouldRecordContinuousPoint(previous, point, toX, toY)) continue;
        accepted.push(point);
        previous = point;
      }
      if (accepted.length > 0) {
        applyCreationOutcome(session.pointerMoveBatch(accepted));
      }
    };

    const handleUp = (event: PointerEvent) => {
      if (creationReleaseGuardRef.current === event.pointerId) {
        creationReleaseGuardRef.current = null;
        return;
      }
      if (machineRef.current.state !== "Drawing") return;
      const session = creationSessionRef.current;
      if (!session) return;

      const dragState = creationDragRef.current;
      const samePointer =
        dragState?.pointerId === event.pointerId ||
        activePointerIdRef.current == null ||
        activePointerIdRef.current === event.pointerId;
      if (
        session.definition.creationMode === "two-point" &&
        dragState?.dragged &&
        samePointer
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        // A queued preview must not run after the commit and resurrect the
        // rubber band. Apply the exact release location synchronously first.
        creationMoveCoalescerRef.current?.cancel();
        applyCreationMove(event);
        const anchors = machineRef.current.anchors;
        const finalPoint = anchors[anchors.length - 1];
        if (finalPoint) {
          applyCreationOutcome(session.pointerUp(finalPoint, true));
        } else {
          reset();
        }
        return;
      }

      if (session.definition.creationMode !== "pointer-continuous") {
        // A stationary first click is intentionally left open for the existing
        // click-click gesture. Release capture and chart freeze, but preserve
        // the CreationSession so the next pointerdown supplies anchor two.
        if (samePointer) {
          event.preventDefault();
          event.stopPropagation();
          releaseCapture();
          pointerClaimedRef.current = false;
          dragActiveRef.current = false;
          freezeChartRef.current?.(false);
          creationDragRef.current = null;
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const raw = fromEvent(event);
      const rawPoint = raw ? withPointerPressure(raw, event) : null;
      const point = rawPoint && session.definition.magnetEligible
        ? snapPointRef.current?.(rawPoint, session.tool, event) ?? rawPoint
        : rawPoint;
      const previous = session.points[session.points.length - 1];
      const accept = !!point && shouldRecordContinuousPoint(previous, point, toX, toY);
      applyCreationOutcome(session.pointerUp(point ?? undefined, accept));
    };

    const handleCancel = () => {
      creationReleaseGuardRef.current = null;
      if (machineRef.current.state !== "Drawing") return;
      const session = creationSessionRef.current;
      if (session) applyCreationOutcome(session.cancel());
      else reset();
    };

    document.addEventListener("pointerdown", handleDown, true);
    document.addEventListener("pointermove", handleMove, true);
    document.addEventListener("pointerup", handleUp, true);
    document.addEventListener("pointercancel", handleCancel, true);
    return () => {
      document.removeEventListener("pointerdown", handleDown, true);
      document.removeEventListener("pointermove", handleMove, true);
      document.removeEventListener("pointerup", handleUp, true);
      document.removeEventListener("pointercancel", handleCancel, true);
      creationMoves.cancel();
      if (creationMoveCoalescerRef.current === creationMoves) {
        creationMoveCoalescerRef.current = null;
      }
      // Intentional: read the machine state as it is *now*, at cleanup time.
      finishCreationOnTeardown(machineRef, creationSessionRef, reset);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
