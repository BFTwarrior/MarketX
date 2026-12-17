import { drawingHitCursor } from "../renderer/controlPoints";
import { hitTest } from "../hittest/HitTestEngine";
import { getDrawingToolManifestEntry } from "../../../../types/drawingToolManifest";
import { constrainGannResize } from "../tools/plugins/gannGeometry";
import { constrainPointTo45Degrees } from "../tools/plugins/lineGeometry";
import { constrainMovePointerToAxis } from "./transformConstraints";
import { latestPointerSample, isOverCanvas, isOverDrawingUI } from "./pointerUtils";
import { publishDrawingLivePreview } from "./drawingLivePreview";
import { pointerPixelsOption } from "./transformPointerDown";
import type { Drawing, Point } from "@/types";
import type { TransformPointerSessionRuntime } from "./transformPointerSessionRuntime";

export function createApplyTransformDragMove(
  runtime: TransformPointerSessionRuntime,
): (event: PointerEvent) => void {
  return (event) => {
    const machine = runtime.machineRef.current;
    if (
      (machine.state !== "MovingDrawing" && machine.state !== "ResizingHandle") ||
      !runtime.transformSessionRef.current ||
      (runtime.activePointerIdRef.current != null &&
        event.pointerId !== runtime.activePointerIdRef.current)
    ) {
      return;
    }
    const rawPoint = runtime.fromEvent(event);
    if (!rawPoint) return;
    const session = runtime.transformSessionRef.current;
    const definition = getDrawingToolManifestEntry(session.tool);
    runtime.pendingGannRatioRef.current = null;
    let point = definition.magnetEligible && runtime.snapPointRef.current
      ? session.pointerAdjustedForSnap(rawPoint, (sample) =>
          runtime.snapPointRef.current!(sample, session.tool, event),
        )
      : rawPoint;
    if (event.shiftKey && session.mode === "move") {
      point = constrainMovePointerToAxis(session.dragStart, point, runtime.toX, runtime.toY);
    }
    if (
      definition.gannScaleConstraint === "price-bar-ratio" &&
      definition.gannFamily &&
      session.mode === "resize" &&
      !session.isMulti &&
      session.primaryOriginal.length === 2
    ) {
      const current = runtime.getState();
      const drawing = current.drawings.find((item: Drawing) => item.id === session.drawingId);
      const constrained = drawing
        ? constrainGannResize(
            drawing,
            definition.gannFamily,
            session.primaryOriginal,
            session.anchorIndex,
            point,
            current.adapterContext,
            event.shiftKey,
          )
        : null;
      if (constrained && drawing) {
        point = constrained.point;
        if (event.shiftKey) {
          runtime.pendingGannRatioRef.current = {
            drawingId: drawing.id,
            gann: constrained.gann,
          };
        }
      }
    }
    if (
      event.shiftKey &&
      definition.angleConstraint === "45-degree" &&
      definition.handleProfile === "raw-points" &&
      session.mode === "resize" &&
      session.primaryOriginal.length === 2
    ) {
      const opposite = session.primaryOriginal[session.anchorIndex === 0 ? 1 : 0];
      if (opposite) point = constrainPointTo45Degrees(opposite, point, runtime.toX, runtime.toY);
    }
    const multiMap = runtime.livePointsWorkRef.current;
    multiMap.clear();
    for (const [id, points] of session.update(point)) {
      multiMap.set(id, points);
    }
    const primary = multiMap.get(session.drawingId);
    if (
      machine.state === "MovingDrawing" &&
      machine.dragAnchor < 0 &&
      primary &&
      session.hasChanged(session.drawingId, primary)
    ) {
      runtime.setHovered(session.drawingId, "grabbing");
    }
    runtime.livePointsRef.current = multiMap;
    const previewToken = runtime.livePreviewSessionRef.current as string | null;
    const previewSource = runtime.livePreviewContextRef.current;
    if (previewToken && previewSource) {
      const previews: Drawing[] = [];
      for (const [id, points] of multiMap) {
        const original = runtime.livePreviewOriginalsRef.current.get(id);
        if (!original) continue;
        const pendingGann = runtime.pendingGannRatioRef.current;
        previews.push({
          ...original,
          points: points.map((item: Point) => ({ ...item })),
          ...(pendingGann?.drawingId === id ? { gann: pendingGann.gann } : {}),
        });
      }
      publishDrawingLivePreview(previewToken, previewSource, previews);
    }
    runtime.scheduleRedrawRef.current();
  };
}

export function createTransformPointerMoveHandler(
  runtime: TransformPointerSessionRuntime,
): (event: PointerEvent) => void {
  return (event) => {
    const machine = runtime.machineRef.current;
    if (machine.state === "MovingDrawing" || machine.state === "ResizingHandle") {
      event.preventDefault();
      event.stopPropagation();
      if (
        runtime.activePointerIdRef.current == null ||
        event.pointerId === runtime.activePointerIdRef.current
      ) {
        runtime.dragMoves.push(latestPointerSample(event));
      }
      return;
    }
    if (machine.state !== "Idle") return;
    if (!isOverCanvas(event, runtime.canvas)) {
      runtime.cancelHoverFrame();
      runtime.setHovered(null, null);
      return;
    }
    if (isOverDrawingUI(event)) return;
    const current = runtime.getState();
    if (getDrawingToolManifestEntry(current.activeTool).modeInteraction !== "selection") {
      runtime.setHovered(null, null);
      return;
    }
    runtime.pendingHoverEventRef.current = event;
    if (runtime.hoverRafRef.current == null) {
      runtime.hoverRafRef.current = requestAnimationFrame(() => {
        runtime.hoverRafRef.current = null;
        const pendingEvent = runtime.pendingHoverEventRef.current;
        runtime.pendingHoverEventRef.current = null;
        const state = runtime.getState();
        if (
          !pendingEvent ||
          runtime.machineRef.current.state !== "Idle" ||
          getDrawingToolManifestEntry(state.activeTool).modeInteraction !== "selection"
        ) {
          return;
        }
        const hit = hitTest(state.drawings, null, runtime.toX, runtime.toY, {
          selectedDrawingIds: state.selectedDrawingIds,
          pointerType: pendingEvent.pointerType,
          paneHeight: state.paneHeight,
          ...pointerPixelsOption(pendingEvent, runtime.canvasRef.current),
        });
        const hoveredId = hit?.drawing.id ?? null;
        if (hoveredId !== null) {
          runtime.setHovered(
            hoveredId,
            drawingHitCursor(hit?.target === "body"),
            hit?.target === "body" ? -1 : hit?.anchorIndex ?? -1,
          );
        } else {
          runtime.setHovered(null, null, -1, true);
        }
      });
    }
  };
}
