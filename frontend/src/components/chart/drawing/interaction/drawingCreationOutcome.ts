import { useCallback } from "react";
import type { Candle, Drawing, DrawingDataTick, DrawingTool, Point, Timeframe } from "@/types";
import { TF_SECONDS } from "@/types";
import type { DrawingAdapterInteractionContext } from "../tools/ToolRegistry";
import { uid } from "@/utils/id";
import type { CreationSession, CreationSessionOutcome } from "./CreationSession";
import type { Machine } from "./machine";
import { simplifyProjectedPoints } from "./FreeformSimplification";
import {
  buildDrawingDataSnapshot,
  drawingDataSnapshotDetailForTool,
} from "../data/drawingDataSnapshot";
import {
  selectCachedVolumeProfileHistory,
  type VolumeProfileHistoryRequest,
} from "../data/volumeProfileHistory";
import { resolveDrawingCreationDefaults, type DrawingToolPreferences } from "../settings/drawingToolPreferences";

type CreationState = {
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

export interface DrawingCreationOutcomeOptions {
  creationSessionRef: { current: CreationSession | null };
  machineRef: { current: Machine };
  getState: (options?: { includeSnapshotData?: boolean }) => CreationState;
  addDrawing: (drawing: Drawing) => void;
  updateDrawing: (input: { id: string; patch: Partial<Drawing> }) => void;
  reset: () => void;
  patchMachine: (next: Partial<Machine>, publish?: boolean) => void;
  toX: (time: number) => number | null;
  toY: (price: number) => number | null;
  loadVolumeProfileHistoryRef: {
    current?: (request: VolumeProfileHistoryRequest) => Promise<readonly Candle[] | undefined>;
  };
}

function prepareCreationSnapshot(
  options: DrawingCreationOutcomeOptions,
  session: CreationSession,
  outcome: Extract<CreationSessionOutcome, { kind: "commit" }>,
) {
  const profileDetail = session.definition.dataSnapshotDetail === "volume-profile";
  const current = options.getState({ includeSnapshotData: profileDetail });
  const tolerance = session.definition.pointSimplificationTolerance;
  const points = tolerance
    ? simplifyProjectedPoints(outcome.points, options.toX, options.toY, tolerance)
    : outcome.points;
  const capturedAt = Math.floor(Date.now() / 1000);
  const historyRequest = profileDetail && session.definition.dataSnapshot && current.timeframe
    ? {
        mode: session.definition.dataSnapshot,
        points: points.map((point) => ({ ...point })),
        candles: current.candles.map((candle) => ({ ...candle })),
        symbol: current.symbol,
        timeframe: current.timeframe,
        capturedAt,
      } satisfies VolumeProfileHistoryRequest
    : undefined;
  const lowerTimeframeBars = historyRequest && current.cachedCandles
    ? selectCachedVolumeProfileHistory(historyRequest, current.cachedCandles)
    : undefined;
  const detailStart = session.definition.dataSnapshot === "between-anchors" && points[1]
    ? Math.min(points[0].time, points[1].time)
    : points[0]?.time ?? capturedAt;
  const detailEnd = session.definition.dataSnapshot === "between-anchors" && points[1]
    ? Math.min(
        Math.max(points[0].time, points[1].time) +
          (current.timeframe ? TF_SECONDS[current.timeframe] : 0),
        capturedAt,
      )
    : capturedAt;
  const ticks = profileDetail
    ? current.recentTicks?.filter(
        (tick) => tick.time !== undefined && tick.time >= detailStart && tick.time < detailEnd,
      )
    : undefined;
  const detail = drawingDataSnapshotDetailForTool(
    session.definition,
    current.adapterContext?.tickSize,
    profileDetail
      ? { lowerTimeframeBars, ticks, tickCoverage: current.recentTickCoverage }
      : undefined,
  );
  const snapshot = session.definition.dataSnapshot
    ? buildDrawingDataSnapshot(
        session.definition.dataSnapshot,
        points,
        current.candles,
        current.symbol,
        capturedAt,
        detail,
      )
    : undefined;
  return { current, points, historyRequest, lowerTimeframeBars, ticks, snapshot, capturedAt };
}

function enrichVolumeProfileSnapshot(
  options: DrawingCreationOutcomeOptions,
  drawingId: string,
  request: VolumeProfileHistoryRequest,
  current: CreationState,
  ticks: DrawingDataTick[] | undefined,
): void {
  const initialTicks = ticks?.map((tick) => ({ ...tick }));
  const tickCoverage = current.recentTickCoverage
    ? { ...current.recentTickCoverage }
    : undefined;
  void options.loadVolumeProfileHistoryRef.current!(request).then((loadedBars) => {
    if (!loadedBars?.length) return;
    const enriched = buildDrawingDataSnapshot(
      request.mode,
      request.points,
      request.candles,
      request.symbol,
      request.capturedAt,
      {
        tickSize: current.adapterContext?.tickSize,
        lowerTimeframeBars: loadedBars,
        ticks: initialTicks,
        tickCoverage,
      },
    );
    if (enriched) options.updateDrawing({ id: drawingId, patch: { dataSnapshot: enriched } });
  }).catch(() => {
    // The initial chart-timeframe snapshot remains authoritative.
  });
}

function commitCreatedDrawing(
  options: DrawingCreationOutcomeOptions,
  session: CreationSession,
  outcome: Extract<CreationSessionOutcome, { kind: "commit" }>,
): void {
  const prepared = prepareCreationSnapshot(options, session, outcome);
  const drawingId = uid("dw");
  options.addDrawing({
    ...resolveDrawingCreationDefaults(
      session.tool,
      prepared.current.drawingToolPreferences.toolDefaults[session.tool],
      prepared.current.drawColor,
    ),
    id: drawingId,
    tool: session.tool,
    points: prepared.points,
    ...(prepared.snapshot ? { dataSnapshot: prepared.snapshot } : {}),
  } as Drawing);
  if (
    prepared.historyRequest &&
    !prepared.lowerTimeframeBars &&
    options.loadVolumeProfileHistoryRef.current
  ) {
    enrichVolumeProfileSnapshot(
      options,
      drawingId,
      prepared.historyRequest,
      prepared.current,
      prepared.ticks,
    );
  }
}

export function useDrawingCreationOutcome(
  options: DrawingCreationOutcomeOptions,
): (outcome: CreationSessionOutcome) => void {
  return useCallback((outcome: CreationSessionOutcome) => {
    const session = options.creationSessionRef.current;
    if (!session) return;
    if (outcome.kind === "preview") {
      const publish = options.machineRef.current.state !== "Drawing";
      options.patchMachine({
        state: "Drawing",
        anchors: outcome.points,
        drawingTool: session.tool,
      }, publish);
      return;
    }
    if (outcome.kind === "commit") commitCreatedDrawing(options, session, outcome);
    options.reset();
  }, [options.addDrawing, options.creationSessionRef, options.getState, options.loadVolumeProfileHistoryRef,
    options.machineRef, options.patchMachine, options.reset, options.toX, options.toY, options.updateDrawing]);
}
