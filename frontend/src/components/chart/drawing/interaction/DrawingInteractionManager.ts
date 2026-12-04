"use client";
import {
  useRef,
  useState,
  useCallback,
  useEffect,
  useLayoutEffect,
} from "react";
import type {
  Candle,
  Drawing,
  DrawingDataTick,
  DrawingTool,
  Point,
  Timeframe,
} from "../../../../types";
import {
  resolveGannConfig,
  TF_SECONDS,
  type GannConfig,
} from "../../../../types";
import { getDrawingToolManifestEntry } from "../../../../types/drawingToolManifest";
import { uid } from "@/utils/id";
import type { DrawingMenuState } from "../../DrawingContextMenu";
import type { Command, DrawingMoveChange } from "../history/CommandManager";
import {
  DeleteDrawingCommand,
} from "../history/CommandManager";
import {
  createInitialMachine,
  type Machine,
} from "./machine";
import { PointerFrameCoalescer } from "./PointerFrameCoalescer";
import { getFrameClientRect } from "./FrameRectCache";
import {
  coalescedPointerSamples,
  isOverCanvas,
  isOverDrawingUI,
  latestPointerSample,
  shouldRecordContinuousPoint,
  withPointerPressure,
} from "./pointerUtils";
import {
  advanceCreationDrag,
  createCreationDragState,
  type CreationDragState,
} from "./CreationGesture";
import {
  CreationSession,
  type CreationSessionOutcome,
} from "./CreationSession";
import { TransformSession } from "./TransformSession";
import { constrainMovePointerToAxis } from "./transformConstraints";
import { EraseSession } from "./EraseSession";
import { hitTest, type HitResult } from "../hittest/HitTestEngine";
import { SelectionSession } from "./SelectionSession";
import { useDrawingKeyboardShortcuts } from "./useDrawingKeyboardShortcuts";
import { useCreationPointerSession } from "./useCreationPointerSession";
import { useTransformPointerSession } from "./useTransformPointerSession";
import {
  clearDrawingLivePreview,
  type DrawingLivePreviewToken,
} from "./drawingLivePreview";
import { simplifyProjectedPoints } from "./FreeformSimplification";
import { constrainPointTo45Degrees } from "../tools/plugins/lineGeometry";
import {
  resolveDrawingCreationDefaults,
  type DrawingToolPreferences,
} from "../settings/drawingToolPreferences";
import { buildDrawingDataSnapshot, drawingDataSnapshotDetailForTool } from "../data/drawingDataSnapshot";
import {
  selectCachedVolumeProfileHistory,
  type VolumeProfileHistoryRequest,
} from "../data/volumeProfileHistory";
import type { DrawingAdapterInteractionContext } from "../tools/ToolRegistry";
import {
  constrainGannAnchor,
  constrainGannResize,
} from "../tools/plugins/gannGeometry";

export {
  createInitialMachine,
  INITIAL_MACHINE,
  type InteractionState,
  type Machine,
} from "./machine";


export interface InteractionStateReadOptions {
  /** Expensive tick/history copies are only required by profile-tool commits. */
  includeSnapshotData?: boolean;
}

export interface DrawingInteractionManagerOpts {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  fromEvent: (e: PointerEvent) => Point | null;
  toX: (time: number) => number | null;
  toY: (price: number) => number | null;
  getState: (options?: InteractionStateReadOptions) => {
    drawings: Drawing[];
    activeTool: DrawingTool;
    drawColor: string;
    drawingToolPreferences: DrawingToolPreferences;
    drawingsLocked: boolean;
    ctxReady: boolean;
    selectedDrawingId: string | null;
    selectedDrawingIds: Set<string>;
    candles: Candle[];
    symbol: string;
    timeframe?: Timeframe;
    cachedCandles?: Record<string, Candle[]>;
    recentTicks?: DrawingDataTick[];
    recentTickCoverage?: { start: number; end: number };
    adapterContext?: DrawingAdapterInteractionContext;
  };
  addDrawing: (d: Drawing) => void;
  updateDrawing: (arg: { id: string; patch: Partial<Drawing> }) => void;
  removeDrawing: (id: string) => void;
  selectDrawing: (id: string | null) => void;
  toggleSelectDrawing: (id: string) => void;
  setActiveTool: (t: DrawingTool) => void;
  scheduleRedraw: () => void;
  commitMoves: (changes: readonly DrawingMoveChange[]) => void;
  executeCommand?: (cmd: Command) => void;
  undo?: () => void;
  redo?: () => void;
  selectAll?: () => void;
  duplicateDrawing?: (id: string) => void;
  openDrawingSettings?: (id: string) => void;
  /** Called when the Text tool is placed so the React inline editor can open. */
  onTextPlace?: (tool: DrawingTool, point: Point, color: string) => void;
  /** Capability-aware OHLC snapping supplied by the chart composition root. */
  snapPoint?: (point: Point, tool: DrawingTool, event: PointerEvent) => Point;
  /** Changing this value cancels any in-flight interaction synchronously. */
  cancellationKey?: string;
  /**
   * Synchronously freeze (busy=true) / restore (busy=false) the chart's pan &
   * zoom. Invoked the instant a drag or draw begins — inside the pointerdown
   * handler, before any pointermove can fire — so a fast drag can't leak the
   * first move(s) into the chart's pressedMouseMove pan/scale handler.
   */
  freezeChart?: (busy: boolean) => void;
  /** Optional normal-history enrichment for capability-declared profile tools. */
  loadVolumeProfileHistory?: (
    request: VolumeProfileHistoryRequest,
  ) => Promise<readonly Candle[] | undefined>;
  /** Send supported tools to the host-selected drawing engine when it is mounted. */
  shouldDelegateTool?: (tool: DrawingTool) => boolean;
  /** Prevent the legacy hit-test/eraser from taking ownership of external drawings. */
  isDelegatedDrawing?: (drawing: Drawing) => boolean;
  /** When an external drawing is selected, let its engine handle empty-space clicks. */
  shouldDelegateCursor?: () => boolean;
}

export interface DrawingInteractionHandle {
  machine: Machine;
  cursorStyle: string;
  ctxMenu: DrawingMenuState | null;
  setCtxMenu: (m: DrawingMenuState | null) => void;
  reset: () => void;
  machineRef: React.RefObject<Machine | null>;
  livePointsRef: React.RefObject<Map<string, Point[]> | null>;
  drawingIdRef: React.RefObject<string | null>;
  hoveredIdRef: React.RefObject<string | null>;
  /** Hovered control point of the hovered drawing (-1 = body only). */
  hoveredAnchorIndexRef: React.RefObject<number>;
  hoveredDrawingId: string | null;
  lineTextHintOwner: string | null;
  isPointerClaimed: () => boolean;
}

export function useDrawingInteractionManager(
  opts: DrawingInteractionManagerOpts,
): DrawingInteractionHandle {
  const {
    canvasRef,
    fromEvent,
    toX,
    toY,
    getState,
    addDrawing,
    updateDrawing,
    removeDrawing,
    selectDrawing,
    toggleSelectDrawing,
    setActiveTool,
    scheduleRedraw,
    commitMoves,
    executeCommand,
    undo,
    redo,
    selectAll,
    openDrawingSettings,
    onTextPlace,
    snapPoint,
    freezeChart,
    loadVolumeProfileHistory,
    cancellationKey,
  } = opts;
  const freezeChartRef = useRef(freezeChart);
  freezeChartRef.current = freezeChart;
  const openDrawingSettingsRef = useRef(openDrawingSettings);
  openDrawingSettingsRef.current = openDrawingSettings;
  const snapPointRef = useRef(snapPoint);
  snapPointRef.current = snapPoint;
  const loadVolumeProfileHistoryRef = useRef(loadVolumeProfileHistory);
  loadVolumeProfileHistoryRef.current = loadVolumeProfileHistory;
  const shouldDelegateToolRef = useRef(opts.shouldDelegateTool);
  shouldDelegateToolRef.current = opts.shouldDelegateTool;
  const isDelegatedDrawingRef = useRef(opts.isDelegatedDrawing);
  isDelegatedDrawingRef.current = opts.isDelegatedDrawing;
  const shouldDelegateCursorRef = useRef(opts.shouldDelegateCursor);
  shouldDelegateCursorRef.current = opts.shouldDelegateCursor;

  const [machine, setMachine] = useState<Machine>(() => createInitialMachine());
  const [hoveredDrawingId, setHoveredDrawingId] = useState<string | null>(null);
  const [hoveredCursor, setHoveredCursor] = useState<string | null>(null);
  const [lineTextClickOwner, setLineTextClickOwner] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<DrawingMenuState | null>(null);
  const machineRef = useRef<Machine>(machine);
  const scheduleRedrawRef = useRef(scheduleRedraw);
  scheduleRedrawRef.current = scheduleRedraw;
  const livePointsRef = useRef<Map<string, Point[]> | null>(null);
  const livePointsWorkRef = useRef<Map<string, Point[]>>(new Map());
  const livePreviewSessionRef = useRef<DrawingLivePreviewToken | null>(null);
  const hoverRafRef = useRef<number | null>(null);
  const pendingHoverEventRef = useRef<PointerEvent | null>(null);
  const dragMoveCoalescerRef = useRef<PointerFrameCoalescer<PointerEvent> | null>(
    null,
  );
  const creationMoveCoalescerRef = useRef<PointerFrameCoalescer<PointerEvent> | null>(
    null,
  );
  const creationSessionRef = useRef<CreationSession | null>(null);
  const creationDragRef = useRef<CreationDragState | null>(null);
  // A two-point tool can commit on pointerdown (the click-click flow). Keep
  // that physical pointer transaction quarantined until its matching pointerup;
  // otherwise a browser/embedded surface that replays a move/down while the
  // finishing button is still held can immediately arm the next drawing.
  const creationReleaseGuardRef = useRef<number | null>(null);
  const transformSessionRef = useRef<TransformSession | null>(null);
  const eraseSessionRef = useRef(
    new EraseSession(
      (drawings, point) => hitTest(
        drawings as Drawing[],
        point,
        toX,
        toY,
      )?.drawing ?? null,
    ),
  );
  const selectionSessionRef = useRef(new SelectionSession());
  const suppressNativeDoubleClickUntilRef = useRef(0);
  const drawingIdRef = useRef<string | null>(null);
  const hoveredIdRef = useRef<string | null>(null);
  const hoveredAnchorIndexRef = useRef<number>(-1);
  const setHovered = useCallback(
    (id: string | null, cursor: string | null, anchorIndex: number | null = null, keepToolbar = false) => {
      const nextAnchorIndex = anchorIndex ?? -1;
      // The anchor index changes while the hovered id stays the same when the
      // pointer travels between two control points; both must repaint so the
      // TradingView hover halo follows the pointer.
      if (
        hoveredIdRef.current !== id ||
        hoveredAnchorIndexRef.current !== nextAnchorIndex
      ) {
        hoveredIdRef.current = id;
        hoveredAnchorIndexRef.current = nextAnchorIndex;
        scheduleRedrawRef.current();
      }
      if (!keepToolbar) setHoveredDrawingId(id);
      setHoveredCursor((current) => current === cursor ? current : cursor);
    },
    [],
  );
  const clipboardRef = useRef<Drawing | null>(null);
  const pendingGannRatioRef = useRef<{
    drawingId: string;
    gann: GannConfig;
  } | null>(null);
  const originalGannRef = useRef<GannConfig | undefined>(undefined);
  const originalResolvedTradeRef = useRef<{
    drawingId: string;
    tradeStatus: "tp_hit" | "sl_hit";
    hitTime: number | undefined;
    hitPrice: number | undefined;
  } | null>(null);
  const pointerClaimedRef = useRef(false);
  // True for the exact duration of a body-move / handle-resize drag. Set
  // synchronously on pointerdown and cleared on release. Gates the capture-phase
  // mouse/touch/wheel blocker below so a fast drag can't leak ANY event into
  // lightweight-charts' own mouse handlers (LWC listens to mousedown/mousemove,
  // NOT pointer events, so merely stopping pointerdown propagation never blocked
  // its pan; the option-freeze raced against the first leaked move).
  const dragActiveRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const captureTargetRef = useRef<Element | null>(null);
  // Manual double-click detection for finishing freeform draws (Path, Polyline…).
  // `PointerEvent.detail` is unreliable on `pointerdown` (0 in many browsers), so
  // we track the previous down's time + screen position instead.
  const patchMachine = useCallback((next: Partial<Machine>, publish = true) => {
    const updated = { ...machineRef.current, ...next };
    machineRef.current = updated;
    if (publish) setMachine(updated);
    scheduleRedrawRef.current();
  }, []);
  const transition = useCallback(
    (next: Partial<Machine>) => patchMachine(next, true),
    [patchMachine],
  );
  const cancelHoverFrame = useCallback(() => {
    pendingHoverEventRef.current = null;
    if (hoverRafRef.current != null) {
      cancelAnimationFrame(hoverRafRef.current);
      hoverRafRef.current = null;
    }
  }, []);
  const capturePointer = useCallback((event: PointerEvent, fallback: Element) => {
    const target = event.target instanceof Element ? event.target : fallback;
    try {
      target.setPointerCapture(event.pointerId);
      captureTargetRef.current = target;
    } catch {
      // Document capture listeners remain the compatibility fallback.
      captureTargetRef.current = null;
    }
  }, []);
  const releaseCapture = useCallback(() => {
    const c = captureTargetRef.current ?? canvasRef.current;
    const p = activePointerIdRef.current;
    // Clear ownership before releasePointerCapture can dispatch
    // lostpointercapture, preventing a normal release from looking cancelled.
    activePointerIdRef.current = null;
    captureTargetRef.current = null;
    if (c && p != null) {
      try {
        c.releasePointerCapture(p);
      } catch {
        /* ok */
      }
    }
  }, [canvasRef]);
  const reset = useCallback(() => {
    const nextMachine = createInitialMachine();
    machineRef.current = nextMachine;
    setMachine(nextMachine);
    releaseCapture();
    pointerClaimedRef.current = false;
    dragActiveRef.current = false;
    dragMoveCoalescerRef.current?.cancel();
    creationMoveCoalescerRef.current?.cancel();
    livePointsRef.current = null;
    livePointsWorkRef.current.clear();
    clearDrawingLivePreview(livePreviewSessionRef.current);
    livePreviewSessionRef.current = null;
    drawingIdRef.current = null;
    cancelHoverFrame();
    creationSessionRef.current = null;
    creationDragRef.current = null;
    transformSessionRef.current = null;
    pendingGannRatioRef.current = null;
    originalGannRef.current = undefined;
    originalResolvedTradeRef.current = null;
    // Restore chart pan/zoom synchronously when the interaction ends.
    freezeChartRef.current?.(false);
    scheduleRedrawRef.current();
  }, [cancelHoverFrame, releaseCapture]);

  const applyCreationOutcome = useCallback(
    (outcome: CreationSessionOutcome) => {
      const session = creationSessionRef.current;
      if (!session) return;
      if (outcome.kind === "preview") {
        // Canvas reads machineRef directly. Publish only the transition into
        // Drawing; anchor-only previews stay off React's reconciliation path.
        const publish = machineRef.current.state !== "Drawing";
        patchMachine({
          state: "Drawing",
          anchors: outcome.points,
          drawingTool: session.tool,
        }, publish);
        return;
      }
      if (outcome.kind === "commit") {
        const profileDetail = session.definition.dataSnapshotDetail === "volume-profile";
        const cur = getState({ includeSnapshotData: profileDetail });
        const tolerance = session.definition.pointSimplificationTolerance;
        const points = tolerance
          ? simplifyProjectedPoints(outcome.points, toX, toY, tolerance)
          : outcome.points;
        const capturedAt = Math.floor(Date.now() / 1000);
        const historyRequest = profileDetail && session.definition.dataSnapshot && cur.timeframe
          ? {
              mode: session.definition.dataSnapshot,
              points: points.map((point) => ({ ...point })),
              candles: cur.candles.map((candle) => ({ ...candle })),
              symbol: cur.symbol,
              timeframe: cur.timeframe,
              capturedAt,
            } satisfies VolumeProfileHistoryRequest
          : undefined;
        const lowerTimeframeBars = historyRequest && cur.cachedCandles
          ? selectCachedVolumeProfileHistory(historyRequest, cur.cachedCandles)
          : undefined;
        const detailStart = session.definition.dataSnapshot === "between-anchors" && points[1]
          ? Math.min(points[0].time, points[1].time)
          : points[0]?.time ?? capturedAt;
        const detailEnd = session.definition.dataSnapshot === "between-anchors" && points[1]
          ? Math.min(
              Math.max(points[0].time, points[1].time) +
                (cur.timeframe ? TF_SECONDS[cur.timeframe] : 0),
              capturedAt,
            )
          : capturedAt;
        const ticks = profileDetail
          ? cur.recentTicks?.filter(
              (tick) => tick.time !== undefined && tick.time >= detailStart && tick.time < detailEnd,
            )
          : undefined;
        const snapshotDetail = drawingDataSnapshotDetailForTool(
          session.definition,
          cur.adapterContext?.tickSize,
          profileDetail ? {
            lowerTimeframeBars,
            ticks,
            tickCoverage: cur.recentTickCoverage,
          } : undefined,
        );
        const dataSnapshot = session.definition.dataSnapshot
          ? buildDrawingDataSnapshot(
              session.definition.dataSnapshot,
              points,
              cur.candles,
              cur.symbol,
              capturedAt,
              snapshotDetail,
            )
          : undefined;
        const drawingId = uid("dw");
        addDrawing({
          ...resolveDrawingCreationDefaults(
            session.tool,
            cur.drawingToolPreferences.toolDefaults[session.tool],
            cur.drawColor,
          ),
          id: drawingId,
          tool: session.tool,
          points,
          ...(dataSnapshot ? { dataSnapshot } : {}),
        } as Drawing);
        if (
          historyRequest &&
          !lowerTimeframeBars &&
          loadVolumeProfileHistoryRef.current
        ) {
          const initialTicks = ticks?.map((tick) => ({ ...tick }));
          const tickCoverage = cur.recentTickCoverage
            ? { ...cur.recentTickCoverage }
            : undefined;
          void loadVolumeProfileHistoryRef.current(historyRequest).then((loadedBars) => {
            if (!loadedBars?.length) return;
            const enriched = buildDrawingDataSnapshot(
              historyRequest.mode,
              historyRequest.points,
              historyRequest.candles,
              historyRequest.symbol,
              historyRequest.capturedAt,
              {
                tickSize: cur.adapterContext?.tickSize,
                lowerTimeframeBars: loadedBars,
                ticks: initialTicks,
                tickCoverage,
              },
            );
            if (enriched) updateDrawing({ id: drawingId, patch: { dataSnapshot: enriched } });
          }).catch(() => {
            // The initial chart-timeframe snapshot remains authoritative.
          });
        }
      }
      reset();
    },
    [addDrawing, getState, patchMachine, reset, toX, toY, updateDrawing],
  );
  const cancellationKeyRef = useRef(cancellationKey);
  cancellationKeyRef.current = cancellationKey;
  const previousCancellationKeyRef = useRef(cancellationKey);
  useLayoutEffect(() => {
    if (
      previousCancellationKeyRef.current !== undefined &&
      previousCancellationKeyRef.current !== cancellationKey
    ) {
      reset();
      setActiveTool("crosshair");
    }
    previousCancellationKeyRef.current = cancellationKey;
  }, [cancellationKey, reset, setActiveTool]);
  const activeTool = getState().activeTool;
  const previousActiveToolRef = useRef(activeTool);
  useLayoutEffect(() => {
    if (
      previousActiveToolRef.current !== activeTool &&
      machineRef.current.state !== "Idle"
    ) {
      reset();
    }
    previousActiveToolRef.current = activeTool;
  }, [activeTool, reset]);

  // ---- Drawing mode ----
  useCreationPointerSession({
    canvasRef,
    fromEvent,
    getState,
    toX,
    toY,
    setActiveTool,
    onTextPlace: opts.onTextPlace,
    machineRef,
    creationSessionRef,
    creationDragRef,
    creationMoveCoalescerRef,
    creationReleaseGuardRef,
    activePointerIdRef,
    pointerClaimedRef,
    dragActiveRef,
    freezeChartRef,
    snapPointRef,
    previousActiveToolRef,
    previousCancellationKeyRef,
    cancellationKeyRef,
    shouldDelegateToolRef,
    reset,
    applyCreationOutcome,
    capturePointer,
    releaseCapture,
  });

  // ---- Cursor mode ----
  useTransformPointerSession({
    activePointerIdRef,
    canvasRef,
    creationSessionRef,
    dragActiveRef,
    dragMoveCoalescerRef,
    drawingIdRef,
    eraseSessionRef,
    freezeChartRef,
    hoverRafRef,
    isDelegatedDrawingRef,
    livePointsRef,
    livePointsWorkRef,
    livePreviewSessionRef,
    machineRef,
    openDrawingSettingsRef,
    originalGannRef,
    originalResolvedTradeRef,
    pendingGannRatioRef,
    pendingHoverEventRef,
    pointerClaimedRef,
    scheduleRedrawRef,
    selectionSessionRef,
    shouldDelegateCursorRef,
    snapPointRef,
    suppressNativeDoubleClickUntilRef,
    transformSessionRef,
    transition,
    reset,
    applyCreationOutcome,
    capturePointer,
    releaseCapture,
    cancelHoverFrame,
    setHovered,
    setLineTextClickOwner,
    getState,
    toX,
    toY,
    fromEvent,
    addDrawing,
    removeDrawing,
    selectDrawing,
    toggleSelectDrawing,
    setActiveTool,
    commitMoves,
    executeCommand,
    setCtxMenu,
    scheduleRedraw,
  });

  // ---- Keyboard ----
  useDrawingKeyboardShortcuts({
    getState: getState as Parameters<typeof useDrawingKeyboardShortcuts>[0]["getState"],
    machineRef,
    creationSessionRef: creationSessionRef as Parameters<typeof useDrawingKeyboardShortcuts>[0]["creationSessionRef"],
    clipboardRef,
    isDelegatedDrawingRef,
    shouldDelegateToolRef,
    applyCreationOutcome: applyCreationOutcome as Parameters<typeof useDrawingKeyboardShortcuts>[0]["applyCreationOutcome"],
    reset,
    setActiveTool,
    addDrawing,
    removeDrawing,
    selectDrawing,
    commitMoves,
    scheduleRedraw,
    undo,
    redo,
    selectAll,
    executeCommand,
  });

  const activeDefinition = getDrawingToolManifestEntry(getState().activeTool);
  const dm = activeDefinition.persistent || activeDefinition.modeInteraction === "erase";
  let cs = "default";
  if (dm) cs = "crosshair";
  if (activeDefinition.modeInteraction === "zoom-in") cs = "zoom-in";
  if (machine.state === "MovingDrawing") cs = machine.dragAnchor < 0 ? hoveredCursor ?? "pointer" : "default";
  if (machine.state === "ResizingHandle") cs = "default";
  if (machine.state === "Idle" && hoveredCursor) cs = hoveredCursor;
  return {
    machine,
    cursorStyle: cs,
    ctxMenu,
    setCtxMenu,
    reset,
    machineRef,
    livePointsRef,
    drawingIdRef,
    hoveredIdRef,
    hoveredAnchorIndexRef,
    hoveredDrawingId,
    // The retained toolbar owner alone does not mean the pointer is on the line.
    lineTextHintOwner: hoveredCursor === "pointer" && hoveredDrawingId === lineTextClickOwner
      ? lineTextClickOwner
      : null,
    isPointerClaimed: () => pointerClaimedRef.current,
  };
}

