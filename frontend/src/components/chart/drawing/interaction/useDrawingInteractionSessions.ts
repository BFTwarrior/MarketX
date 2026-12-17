"use client";

import { useLayoutEffect, useRef } from "react";
import type { DrawingTool } from "../../../../types";
import type { DrawingInteractionManagerOpts } from "./DrawingInteractionManager";
import type { DrawingInteractionStorage } from "./useDrawingInteractionStorage";
import type { DrawingInteractionActions } from "./useDrawingInteractionActions";
import { useDrawingCreationOutcome } from "./drawingCreationOutcome";
import {
  useDrawingKeyboardSession,
  useDrawingPointerSessions,
} from "./useDrawingInteractionSessionBindings";

export function useDrawingInteractionSessions(
  options: DrawingInteractionManagerOpts,
  storage: DrawingInteractionStorage,
  actions: DrawingInteractionActions,
  activeTool: DrawingTool,
): void {
  const applyCreationOutcome = useDrawingCreationOutcome({
    creationSessionRef: storage.creationSessionRef,
    machineRef: storage.machineRef,
    getState: options.getState,
    addDrawing: options.addDrawing,
    updateDrawing: options.updateDrawing,
    reset: actions.reset,
    patchMachine: actions.patchMachine,
    toX: options.toX,
    toY: options.toY,
    loadVolumeProfileHistoryRef: storage.loadVolumeProfileHistoryRef,
  });
  useLayoutEffect(() => {
    if (
      storage.previousCancellationKeyRef.current !== undefined &&
      storage.previousCancellationKeyRef.current !== options.cancellationKey
    ) {
      actions.reset();
      options.setActiveTool("crosshair");
    }
    storage.previousCancellationKeyRef.current = options.cancellationKey;
  }, [options.cancellationKey, actions.reset, options.setActiveTool]);

  useLayoutEffect(() => {
    if (
      storage.previousActiveToolRef.current !== activeTool &&
      storage.machineRef.current.state !== "Idle"
    ) {
      actions.reset();
    }
    storage.previousActiveToolRef.current = activeTool;
  }, [activeTool, actions.reset]);
  useDrawingPointerSessions(options, storage, actions, applyCreationOutcome);
  useDrawingKeyboardSession(options, storage, actions.reset, applyCreationOutcome);
}
