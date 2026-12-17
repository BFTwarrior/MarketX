"use client";

import { useRef, useState } from "react";
import type { Drawing, DrawingTool, Point } from "../../../../types";
import type { GannConfig } from "../../../../types";
import { getDrawingToolManifestEntry } from "../../../../types/drawingToolManifest";
import type { DrawingMenuState } from "../../DrawingContextMenu";
import { createInitialMachine, type Machine } from "./machine";
import { PointerFrameCoalescer } from "./PointerFrameCoalescer";
import { CreationSession } from "./CreationSession";
import type { CreationDragState } from "./CreationGesture";
import { TransformSession } from "./TransformSession";
import { EraseSession } from "./EraseSession";
import { hitTest } from "../hittest/HitTestEngine";
import { SelectionSession } from "./SelectionSession";
import type { DrawingInteractionManagerOpts } from "./DrawingInteractionManager";
import type { DrawingLivePreviewToken } from "./drawingLivePreview";

export function useDrawingInteractionStorage(
  options: DrawingInteractionManagerOpts,
  activeTool: DrawingTool,
) {
  const freezeChartRef = useRef(options.freezeChart);
  freezeChartRef.current = options.freezeChart;
  const openDrawingSettingsRef = useRef(options.openDrawingSettings);
  openDrawingSettingsRef.current = options.openDrawingSettings;
  const snapPointRef = useRef(options.snapPoint);
  snapPointRef.current = options.snapPoint;
  const loadVolumeProfileHistoryRef = useRef(options.loadVolumeProfileHistory);
  loadVolumeProfileHistoryRef.current = options.loadVolumeProfileHistory;

  const [machine, setMachine] = useState<Machine>(() => createInitialMachine());
  const [hoveredDrawingId, setHoveredDrawingId] = useState<string | null>(null);
  const [hoveredCursor, setHoveredCursor] = useState<string | null>(null);
  const [lineTextClickOwner, setLineTextClickOwner] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<DrawingMenuState | null>(null);
  const machineRef = useRef<Machine>(machine);
  const scheduleRedrawRef = useRef(options.scheduleRedraw);
  scheduleRedrawRef.current = options.scheduleRedraw;
  const livePointsRef = useRef<Map<string, Point[]> | null>(null);
  const livePointsWorkRef = useRef<Map<string, Point[]>>(new Map());
  const livePreviewSessionRef = useRef<DrawingLivePreviewToken | null>(null);
  const hoverRafRef = useRef<number | null>(null);
  const pendingHoverEventRef = useRef<PointerEvent | null>(null);
  const dragMoveCoalescerRef = useRef<PointerFrameCoalescer<PointerEvent> | null>(null);
  const creationMoveCoalescerRef = useRef<PointerFrameCoalescer<PointerEvent> | null>(null);
  const creationSessionRef = useRef<CreationSession | null>(null);
  const creationDragRef = useRef<CreationDragState | null>(null);
  const creationReleaseGuardRef = useRef<number | null>(null);
  const transformSessionRef = useRef<TransformSession | null>(null);
  const eraseSessionRef = useRef(
    new EraseSession((drawings, point) =>
      hitTest(drawings as Drawing[], point, options.toX, options.toY)?.drawing ?? null,
    ),
  );
  const selectionSessionRef = useRef(new SelectionSession());
  const suppressNativeDoubleClickUntilRef = useRef(0);
  const drawingIdRef = useRef<string | null>(null);
  const hoveredIdRef = useRef<string | null>(null);
  const hoveredAnchorIndexRef = useRef<number>(-1);
  const clipboardRef = useRef<Drawing | null>(null);
  const pendingGannRatioRef = useRef<{ drawingId: string; gann: GannConfig } | null>(null);
  const originalGannRef = useRef<GannConfig | undefined>(undefined);
  const originalResolvedTradeRef = useRef<{
    drawingId: string;
    tradeStatus: "tp_hit" | "sl_hit";
    hitTime: number | undefined;
    hitPrice: number | undefined;
  } | null>(null);
  const pointerClaimedRef = useRef(false);
  const dragActiveRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const captureTargetRef = useRef<Element | null>(null);
  const cancellationKeyRef = useRef(options.cancellationKey);
  cancellationKeyRef.current = options.cancellationKey;
  const previousCancellationKeyRef = useRef(options.cancellationKey);
  const previousActiveToolRef = useRef(activeTool);

  return {
    freezeChartRef,
    openDrawingSettingsRef,
    snapPointRef,
    loadVolumeProfileHistoryRef,
    machine,
    setMachine,
    hoveredDrawingId,
    setHoveredDrawingId,
    hoveredCursor,
    setHoveredCursor,
    lineTextClickOwner,
    setLineTextClickOwner,
    ctxMenu,
    setCtxMenu,
    machineRef,
    scheduleRedrawRef,
    livePointsRef,
    livePointsWorkRef,
    livePreviewSessionRef,
    hoverRafRef,
    pendingHoverEventRef,
    dragMoveCoalescerRef,
    creationMoveCoalescerRef,
    creationSessionRef,
    creationDragRef,
    creationReleaseGuardRef,
    transformSessionRef,
    eraseSessionRef,
    selectionSessionRef,
    suppressNativeDoubleClickUntilRef,
    drawingIdRef,
    hoveredIdRef,
    hoveredAnchorIndexRef,
    clipboardRef,
    pendingGannRatioRef,
    originalGannRef,
    originalResolvedTradeRef,
    pointerClaimedRef,
    dragActiveRef,
    activePointerIdRef,
    captureTargetRef,
    cancellationKeyRef,
    previousCancellationKeyRef,
    previousActiveToolRef,
  };
}

export type DrawingInteractionStorage = ReturnType<typeof useDrawingInteractionStorage>;
