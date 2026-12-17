"use client";

import { useCallback } from "react";
import { createInitialMachine } from "./machine";
import { clearDrawingLivePreview } from "./drawingLivePreview";
import type { DrawingInteractionStorage } from "./useDrawingInteractionStorage";
import type { DrawingInteractionManagerOpts } from "./DrawingInteractionManager";

export function useDrawingInteractionActions(
  options: DrawingInteractionManagerOpts,
  storage: DrawingInteractionStorage,
) {
  const setHovered = useCallback(
    (id: string | null, cursor: string | null, anchorIndex: number | null = null, keepToolbar = false) => {
      const nextAnchorIndex = anchorIndex ?? -1;
      if (
        storage.hoveredIdRef.current !== id ||
        storage.hoveredAnchorIndexRef.current !== nextAnchorIndex
      ) {
        storage.hoveredIdRef.current = id;
        storage.hoveredAnchorIndexRef.current = nextAnchorIndex;
        storage.scheduleRedrawRef.current();
      }
      if (!keepToolbar) storage.setHoveredDrawingId(id);
      storage.setHoveredCursor((current) => current === cursor ? current : cursor);
    },
    [],
  );
  const patchMachine = useCallback((next: Partial<typeof storage.machine>, publish = true) => {
    const updated = { ...storage.machineRef.current, ...next };
    storage.machineRef.current = updated;
    if (publish) storage.setMachine(updated);
    storage.scheduleRedrawRef.current();
  }, []);
  const transition = useCallback(
    (next: Partial<typeof storage.machine>) => patchMachine(next, true),
    [patchMachine],
  );
  const cancelHoverFrame = useCallback(() => {
    storage.pendingHoverEventRef.current = null;
    if (storage.hoverRafRef.current != null) {
      cancelAnimationFrame(storage.hoverRafRef.current);
      storage.hoverRafRef.current = null;
    }
  }, []);
  const capturePointer = useCallback((event: PointerEvent, fallback: Element) => {
    const target = event.target instanceof Element ? event.target : fallback;
    try {
      target.setPointerCapture(event.pointerId);
      storage.captureTargetRef.current = target;
    } catch {
      storage.captureTargetRef.current = null;
    }
  }, []);
  const releaseCapture = useCallback(() => {
    const target = storage.captureTargetRef.current ?? options.canvasRef.current;
    const pointerId = storage.activePointerIdRef.current;
    storage.activePointerIdRef.current = null;
    storage.captureTargetRef.current = null;
    if (target && pointerId != null) {
      try {
        target.releasePointerCapture(pointerId);
      } catch {
        /* ok */
      }
    }
  }, [options.canvasRef]);
  const reset = useCallback(() => {
    const nextMachine = createInitialMachine();
    storage.machineRef.current = nextMachine;
    storage.setMachine(nextMachine);
    releaseCapture();
    storage.pointerClaimedRef.current = false;
    storage.dragActiveRef.current = false;
    storage.dragMoveCoalescerRef.current?.cancel();
    storage.creationMoveCoalescerRef.current?.cancel();
    storage.livePointsRef.current = null;
    storage.livePointsWorkRef.current.clear();
    clearDrawingLivePreview(storage.livePreviewSessionRef.current);
    storage.livePreviewSessionRef.current = null;
    storage.drawingIdRef.current = null;
    cancelHoverFrame();
    storage.creationSessionRef.current = null;
    storage.creationDragRef.current = null;
    storage.transformSessionRef.current = null;
    storage.pendingGannRatioRef.current = null;
    storage.originalGannRef.current = undefined;
    storage.originalResolvedTradeRef.current = null;
    storage.freezeChartRef.current?.(false);
    storage.scheduleRedrawRef.current();
  }, [cancelHoverFrame, releaseCapture]);
  return { setHovered, patchMachine, transition, cancelHoverFrame, capturePointer, releaseCapture, reset };
}

export type DrawingInteractionActions = ReturnType<typeof useDrawingInteractionActions>;
