"use client";

import type { DrawingTool } from "../../../../types";
import type { DrawingInteractionManagerOpts } from "./DrawingInteractionManager";
import type { DrawingInteractionStorage } from "./useDrawingInteractionStorage";
import type { DrawingInteractionActions } from "./useDrawingInteractionActions";
import type { CreationSessionOutcome } from "./CreationSession";
import { useCreationPointerSession } from "./useCreationPointerSession";
import { useTransformPointerSession } from "./useTransformPointerSession";
import { useDrawingKeyboardShortcuts } from "./useDrawingKeyboardShortcuts";

export function useDrawingPointerSessions(
  options: DrawingInteractionManagerOpts,
  storage: DrawingInteractionStorage,
  actions: DrawingInteractionActions,
  applyCreationOutcome: (outcome: CreationSessionOutcome) => void,
): void {
  useCreationPointerSession({
    canvasRef: options.canvasRef,
    fromEvent: options.fromEvent,
    getState: options.getState,
    toX: options.toX,
    toY: options.toY,
    setActiveTool: options.setActiveTool,
    onTextPlace: options.onTextPlace,
    machineRef: storage.machineRef,
    creationSessionRef: storage.creationSessionRef,
    creationDragRef: storage.creationDragRef,
    creationMoveCoalescerRef: storage.creationMoveCoalescerRef,
    creationReleaseGuardRef: storage.creationReleaseGuardRef,
    activePointerIdRef: storage.activePointerIdRef,
    pointerClaimedRef: storage.pointerClaimedRef,
    dragActiveRef: storage.dragActiveRef,
    freezeChartRef: storage.freezeChartRef,
    snapPointRef: storage.snapPointRef,
    previousActiveToolRef: storage.previousActiveToolRef,
    previousCancellationKeyRef: storage.previousCancellationKeyRef,
    cancellationKeyRef: storage.cancellationKeyRef,
    reset: actions.reset,
    applyCreationOutcome,
    capturePointer: actions.capturePointer,
    releaseCapture: actions.releaseCapture,
  });

  useTransformPointerSession({
    activePointerIdRef: storage.activePointerIdRef,
    canvasRef: options.canvasRef,
    creationSessionRef: storage.creationSessionRef,
    dragActiveRef: storage.dragActiveRef,
    dragMoveCoalescerRef: storage.dragMoveCoalescerRef,
    drawingIdRef: storage.drawingIdRef,
    eraseSessionRef: storage.eraseSessionRef,
    freezeChartRef: storage.freezeChartRef,
    hoverRafRef: storage.hoverRafRef,
    livePointsRef: storage.livePointsRef,
    livePointsWorkRef: storage.livePointsWorkRef,
    livePreviewSessionRef: storage.livePreviewSessionRef,
    machineRef: storage.machineRef,
    openDrawingSettingsRef: storage.openDrawingSettingsRef,
    originalGannRef: storage.originalGannRef,
    originalResolvedTradeRef: storage.originalResolvedTradeRef,
    pendingGannRatioRef: storage.pendingGannRatioRef,
    pendingHoverEventRef: storage.pendingHoverEventRef,
    pointerClaimedRef: storage.pointerClaimedRef,
    scheduleRedrawRef: storage.scheduleRedrawRef,
    selectionSessionRef: storage.selectionSessionRef,
    snapPointRef: storage.snapPointRef,
    suppressNativeDoubleClickUntilRef: storage.suppressNativeDoubleClickUntilRef,
    transformSessionRef: storage.transformSessionRef,
    transition: actions.transition,
    reset: actions.reset,
    applyCreationOutcome,
    capturePointer: actions.capturePointer,
    releaseCapture: actions.releaseCapture,
    cancelHoverFrame: actions.cancelHoverFrame,
    setHovered: actions.setHovered,
    setLineTextClickOwner: storage.setLineTextClickOwner,
    getState: options.getState,
    toX: options.toX,
    toY: options.toY,
    fromEvent: options.fromEvent,
    addDrawing: options.addDrawing,
    removeDrawing: options.removeDrawing,
    selectDrawing: options.selectDrawing,
    toggleSelectDrawing: options.toggleSelectDrawing,
    setActiveTool: options.setActiveTool,
    commitMoves: options.commitMoves,
    executeCommand: options.executeCommand,
    setCtxMenu: storage.setCtxMenu,
    scheduleRedraw: options.scheduleRedraw,
  });
}

export function useDrawingKeyboardSession(
  options: DrawingInteractionManagerOpts,
  storage: DrawingInteractionStorage,
  reset: () => void,
  applyCreationOutcome: (outcome: CreationSessionOutcome) => void,
): void {
  useDrawingKeyboardShortcuts({
    getState: options.getState as Parameters<typeof useDrawingKeyboardShortcuts>[0]["getState"],
    machineRef: storage.machineRef,
    creationSessionRef: storage.creationSessionRef as Parameters<typeof useDrawingKeyboardShortcuts>[0]["creationSessionRef"],
    clipboardRef: storage.clipboardRef,
    applyCreationOutcome: applyCreationOutcome as Parameters<typeof useDrawingKeyboardShortcuts>[0]["applyCreationOutcome"],
    reset,
    setActiveTool: options.setActiveTool,
    addDrawing: options.addDrawing,
    removeDrawing: options.removeDrawing,
    selectDrawing: options.selectDrawing,
    commitMoves: options.commitMoves,
    scheduleRedraw: options.scheduleRedraw,
    undo: options.undo,
    redo: options.redo,
    selectAll: options.selectAll,
    executeCommand: options.executeCommand,
  });
}
