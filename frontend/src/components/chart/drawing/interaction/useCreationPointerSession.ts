"use client";

import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import type { DrawingTool, Point } from "@/types";
import type { Machine } from "./machine";
import type { CreationSession, CreationSessionOutcome } from "./CreationSession";
import type { CreationDragState } from "./CreationGesture";
import type { PointerFrameCoalescer } from "./PointerFrameCoalescer";
import { finishCreationOnTeardown } from "./creationTeardown";
import {
  createCreationPointerCancelHandler,
  createCreationPointerDownHandler,
  createCreationPointerMoveHandler,
  createCreationPointerRuntime,
  createCreationPointerUpHandler,
} from "./creationPointerHandlers";

export type CreationPointerSessionOptions = {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  fromEvent: (event: PointerEvent) => Point | null;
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
  reset: () => void;
  applyCreationOutcome: (outcome: CreationSessionOutcome) => void;
  capturePointer: (event: PointerEvent, fallback: Element) => void;
  releaseCapture: () => void;
};

export function useCreationPointerSession(options: CreationPointerSessionOptions): void {
  const onTextPlaceRef = useRef(options.onTextPlace);
  useEffect(() => {
    onTextPlaceRef.current = options.onTextPlace;
  });

  useEffect(() => {
    const canvas = options.canvasRef.current;
    if (!canvas) return;
    const runtime = createCreationPointerRuntime(options, canvas, onTextPlaceRef);
    const handlers = {
      handleDown: createCreationPointerDownHandler(runtime),
      handleMove: createCreationPointerMoveHandler(runtime),
      handleUp: createCreationPointerUpHandler(runtime),
      handleCancel: createCreationPointerCancelHandler(runtime),
    };
    options.creationMoveCoalescerRef.current = runtime.creationMoves;
    document.addEventListener("pointerdown", handlers.handleDown, true);
    document.addEventListener("pointermove", handlers.handleMove, true);
    document.addEventListener("pointerup", handlers.handleUp, true);
    document.addEventListener("pointercancel", handlers.handleCancel, true);
    return () => {
      document.removeEventListener("pointerdown", handlers.handleDown, true);
      document.removeEventListener("pointermove", handlers.handleMove, true);
      document.removeEventListener("pointerup", handlers.handleUp, true);
      document.removeEventListener("pointercancel", handlers.handleCancel, true);
      runtime.creationMoves.cancel();
      if (options.creationMoveCoalescerRef.current === runtime.creationMoves) {
        options.creationMoveCoalescerRef.current = null;
      }
      finishCreationOnTeardown(options.machineRef, options.creationSessionRef, options.reset);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
