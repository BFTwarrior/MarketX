"use client";

import { useEffect, useRef } from "react";
import type { TransformSession } from "./TransformSession";
import type { RefObject } from "react";
import type { Drawing, DrawingTool, Point } from "@/types";
import type { DrawingMoveChange } from "../history/CommandManager";
import type { Command } from "../history/CommandManager";
import type { GannConfig } from "@/types/gann";
import type { Machine } from "./machine";
import { PointerFrameCoalescer } from "./PointerFrameCoalescer";
import type { DrawingLivePreviewContext } from "./drawingLivePreview";
import {
  createTransformPointerDownHandler,
} from "./transformPointerDown";
import {
  createApplyTransformDragMove,
  createTransformPointerMoveHandler,
} from "./transformPointerMove";
import {
  createChartEventBlocker,
  createTransformContextMenuHandler,
  createTransformNativeDoubleClickHandler,
  createTransformPointerCancelHandler,
  createTransformPointerUpHandler,
  subscribeTransformPointerSession,
} from "./transformPointerCompletion";
import type { TransformPointerSessionRuntime } from "./transformPointerSessionRuntime";

export type TransformPointerSessionOptions = {
  activePointerIdRef: RefObject<any>;
  canvasRef: RefObject<any>;
  creationSessionRef: RefObject<any>;
  dragActiveRef: RefObject<any>;
  dragMoveCoalescerRef: RefObject<any>;
  drawingIdRef: RefObject<any>;
  eraseSessionRef: RefObject<any>;
  freezeChartRef: RefObject<any>;
  hoverRafRef: RefObject<any>;
  livePointsRef: RefObject<any>;
  livePointsWorkRef: RefObject<any>;
  livePreviewSessionRef: RefObject<any>;
  machineRef: RefObject<any>;
  openDrawingSettingsRef: RefObject<any>;
  originalGannRef: RefObject<any>;
  originalResolvedTradeRef: RefObject<any>;
  pendingGannRatioRef: RefObject<any>;
  pendingHoverEventRef: RefObject<any>;
  pointerClaimedRef: RefObject<any>;
  scheduleRedrawRef: RefObject<any>;
  selectionSessionRef: RefObject<any>;
  snapPointRef: RefObject<any>;
  suppressNativeDoubleClickUntilRef: RefObject<any>;
  transformSessionRef: RefObject<TransformSession | null>;
  transition: (next: Partial<Machine>, publish?: boolean) => void;
  reset: () => void;
  applyCreationOutcome: (outcome: any) => void;
  capturePointer: (event: PointerEvent, fallback: Element) => void;
  releaseCapture: () => void;
  cancelHoverFrame: () => void;
  setHovered: (
    id: string | null,
    cursor: string | null,
    anchorIndex?: number | null,
    keepToolbar?: boolean,
  ) => void;
  setLineTextClickOwner: (id: string | null) => void;
  getState: () => any;
  toX: (time: number) => number | null;
  toY: (price: number) => number | null;
  fromEvent: (event: PointerEvent) => Point | null;
  addDrawing: (drawing: Drawing) => void;
  removeDrawing: (id: string) => void;
  selectDrawing: (id: string | null) => void;
  toggleSelectDrawing: (id: string) => void;
  setActiveTool: (tool: DrawingTool) => void;
  commitMoves: (changes: readonly DrawingMoveChange[]) => void;
  executeCommand?: (command: Command) => void;
  setCtxMenu: (menu: any) => void;
  scheduleRedraw: () => void;
};

export function useTransformPointerSession(options: TransformPointerSessionOptions): void {
  const livePreviewContextRef = useRef<DrawingLivePreviewContext | null>(null);
  const livePreviewOriginalsRef = useRef<Map<string, Drawing>>(new Map());

  useEffect(() => {
    const canvas = options.canvasRef.current;
    if (!canvas) return;
    const activeTransformPreviewTokenRef = { current: null as string | null };
    const resetTransformSession = () => {
      options.reset();
      activeTransformPreviewTokenRef.current = null;
    };
    let applyDragMove: (event: PointerEvent) => void = () => undefined;
    const dragMoves = new PointerFrameCoalescer<PointerEvent>((event) => {
      applyDragMove(event);
    });
    const runtime: TransformPointerSessionRuntime = {
      ...options,
      canvas,
      dragMoves,
      activeTransformPreviewTokenRef,
      livePreviewContextRef,
      livePreviewOriginalsRef,
      resetTransformSession,
    };
    applyDragMove = createApplyTransformDragMove(runtime);
    options.dragMoveCoalescerRef.current = dragMoves;
    const handlers = {
      handleDown: createTransformPointerDownHandler(runtime),
      handleMove: createTransformPointerMoveHandler(runtime),
      handleUp: createTransformPointerUpHandler(runtime),
      handleCancel: createTransformPointerCancelHandler(runtime),
      handleContextMenu: createTransformContextMenuHandler(runtime),
      handleNativeDoubleClick: createTransformNativeDoubleClickHandler(runtime),
      blockChartEvent: createChartEventBlocker(runtime),
    };
    return subscribeTransformPointerSession(runtime, handlers);
  }, []);
}
