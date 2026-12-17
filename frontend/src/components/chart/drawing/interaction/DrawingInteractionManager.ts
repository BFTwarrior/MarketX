"use client";

import { getDrawingToolManifestEntry } from "../../../../types/drawingToolManifest";
import type { Drawing, Point } from "../../../../types";
import type { DrawingMenuState } from "../../DrawingContextMenu";
import type { DrawingMoveChange, Command } from "../history/CommandManager";
import type { DrawingAdapterInteractionContext } from "../tools/ToolRegistry";
import type { DrawingToolPreferences } from "../settings/drawingToolPreferences";
import type { DrawingDataTick, DrawingTool, Candle, Timeframe } from "../../../../types";
import type { VolumeProfileHistoryRequest } from "../data/volumeProfileHistory";
import type { Machine } from "./machine";
import { useDrawingInteractionStorage } from "./useDrawingInteractionStorage";
import { useDrawingInteractionActions } from "./useDrawingInteractionActions";
import { useDrawingInteractionSessions } from "./useDrawingInteractionSessions";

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
  const activeTool = opts.getState().activeTool;
  const storage = useDrawingInteractionStorage(opts, activeTool);
  const actions = useDrawingInteractionActions(opts, storage);
  useDrawingInteractionSessions(opts, storage, actions, activeTool);
  const activeDefinition = getDrawingToolManifestEntry(activeTool);
  const drawingMode = activeDefinition.persistent || activeDefinition.modeInteraction === "erase";
  let cursorStyle = "default";
  if (drawingMode) cursorStyle = "crosshair";
  if (activeDefinition.modeInteraction === "zoom-in") cursorStyle = "zoom-in";
  if (storage.machine.state === "MovingDrawing") {
    cursorStyle = storage.machine.dragAnchor < 0
      ? storage.hoveredCursor ?? "pointer"
      : "default";
  }
  if (storage.machine.state === "ResizingHandle") cursorStyle = "default";
  if (storage.machine.state === "Idle" && storage.hoveredCursor) {
    cursorStyle = storage.hoveredCursor;
  }
  return {
    machine: storage.machine,
    cursorStyle,
    ctxMenu: storage.ctxMenu,
    setCtxMenu: storage.setCtxMenu,
    reset: actions.reset,
    machineRef: storage.machineRef,
    livePointsRef: storage.livePointsRef,
    drawingIdRef: storage.drawingIdRef,
    hoveredIdRef: storage.hoveredIdRef,
    hoveredAnchorIndexRef: storage.hoveredAnchorIndexRef,
    hoveredDrawingId: storage.hoveredDrawingId,
    lineTextHintOwner: storage.hoveredCursor === "pointer" &&
      storage.hoveredDrawingId === storage.lineTextClickOwner
      ? storage.lineTextClickOwner
      : null,
    isPointerClaimed: () => storage.pointerClaimedRef.current,
  };
}
