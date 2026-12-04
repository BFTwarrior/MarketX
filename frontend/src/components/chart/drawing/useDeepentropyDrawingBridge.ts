import { useCallback, useEffect, useRef, useState } from "react";
import type { IChartApi, ISeriesApi, SeriesType, Time } from "lightweight-charts";
import {
  DrawingManager,
  type Drawing as LibraryDrawing,
  type DrawingKind,
} from "lightweight-charts-drawing";
import { getDefaultStore } from "jotai";
import type { Candle, Drawing, DrawingTool, Point, Timeframe } from "@/types";
import {
  drawingsAtom,
  selectedDrawingIdAtom,
  selectedDrawingIdsAtom,
} from "@/store/chartStore";
import {
  drawingChartIdAtom,
  drawingLayoutIdAtom,
  symbolAtom,
} from "@/store/chart/chartAtoms";
import { TF_SECONDS } from "@/types";
import { bindDeepentropyControlPoints } from "./renderer/deepentropyControlPoints";
import {
  deepentropyKindForTool,
  deepentropySupportsTool,
  fromDeepentropyDrawing,
  isDeepentropyDrawing,
  toDeepentropyDrawing,
  type DeepentropyDrawing,
} from "./deepentropyDrawingAdapter";
import {
  createDeepentropyLivePreviewLifecycle,
  createDeepentropyLivePreviewSession,
  reconcileDeepentropyDrawingSync,
  subscribeDeepentropyLivePreviewEvents,
  type DeepentropyLivePreviewLifecycle,
  type DeepentropyLivePreviewSession,
} from "./deepentropyLivePreview";

export interface DeepentropyDrawingBridgeOptions {
  chart: IChartApi | null;
  series: ISeriesApi<"Candlestick"> | null;
  candles: readonly Candle[];
  drawings: readonly Drawing[];
  selectedDrawingIds: ReadonlySet<string>;
  activeTool: DrawingTool;
  timeframe: Timeframe;
  timeZone: string;
  anchorBackground: string;
  magnetEnabled: boolean;
  magnetMode: "weak" | "strong" | "indicator";
  keepDrawing: boolean;
  onAdd: (drawing: Drawing) => void;
  onDelete: (drawing: Drawing) => void;
  commitMoves: (changes: readonly {
    id: string;
    newPatch: Partial<Drawing>;
    oldPatch: Partial<Drawing>;
  }[]) => void;
}

interface PendingMove {
  oldPoints: Point[];
}

function copyPoints(points: readonly Point[]): Point[] {
  return points.map(({ time, price, pressure }) => ({
    time,
    price,
    ...(pressure === undefined ? {} : { pressure }),
  }));
}

function sameIds(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id) => right.includes(id));
}

function samePackageDrawing(
  current: LibraryDrawing | undefined,
  next: DeepentropyDrawing,
): boolean {
  if (!current) return false;
  return JSON.stringify([
    current.id,
    current.kind,
    current.points,
    current.style,
    current.locked,
    current.hidden,
    current.name,
    current.text,
  ]) === JSON.stringify([
    next.id,
    next.kind,
    next.points,
    next.style,
    next.locked,
    next.hidden,
    next.name,
    next.text,
  ]);
}

function asLibraryDrawing(drawing: DeepentropyDrawing): LibraryDrawing {
  return drawing as unknown as LibraryDrawing;
}

/**
 * Hosts the open-source drawing package as the renderer and pointer owner for
 * drawings whose geometry/style can be represented losslessly. Jotai remains
 * the persistence, replay, synchronization, and undo source of truth.
 */
export function useDeepentropyDrawingBridge(options: DeepentropyDrawingBridgeOptions) {
  const managerRef = useRef<DrawingManager | null>(null);
  const [managerReady, setManagerReady] = useState(false);
  const syncingRef = useRef(false);
  const pendingMovesRef = useRef(new Map<string, PendingMove>());
  const livePreviewSessionRef = useRef<DeepentropyLivePreviewSession | null>(null);
  const livePreviewLifecycleRef = useRef<DeepentropyLivePreviewLifecycle | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const withStoreSync = useCallback((fn: () => void) => {
    syncingRef.current = true;
    try {
      fn();
    } finally {
      syncingRef.current = false;
    }
  }, []);

  const flushMoves = useCallback(() => {
    const manager = managerRef.current;
    const store = getDefaultStore();
    const currentDrawings = store.get(drawingsAtom);
    const changes = [...pendingMovesRef.current.entries()].flatMap(([id, pending]) => {
      const current = manager?.get(id) as unknown as DeepentropyDrawing | undefined;
      const source = currentDrawings.find((drawing) => drawing.id === id);
      if (!current || !source) return [];
      const updated = fromDeepentropyDrawing(current, source);
      if (
        pending.oldPoints.length === updated.points.length &&
        pending.oldPoints.every((point, index) =>
          point.time === updated.points[index]?.time &&
          point.price === updated.points[index]?.price,
        )
      ) return [];
      return [{
        id,
        oldPatch: { points: pending.oldPoints },
        newPatch: { points: copyPoints(updated.points) },
      }];
    });
    pendingMovesRef.current.clear();
    if (changes.length) optionsRef.current.commitMoves(changes);
  }, []);

  const finishMoves = useCallback(() => {
    const lifecycle = livePreviewLifecycleRef.current;
    if (lifecycle) lifecycle.finishGesture();
    else flushMoves();
  }, [flushMoves]);

  const syncDrawings = useCallback((manager: DrawingManager, drawings: readonly Drawing[]) => {
    const eligible = drawings.filter(isDeepentropyDrawing);
    const eligibleIds = new Set(eligible.map((drawing) => drawing.id));
    withStoreSync(() => {
      for (const drawing of manager.drawings()) {
        if (!eligibleIds.has(drawing.id)) {
          livePreviewSessionRef.current?.discard(drawing.id);
          manager.remove(drawing.id);
        }
      }
      for (const source of eligible) {
        const next = reconcileDeepentropyDrawingSync(
          source,
          manager.get(source.id) as unknown as DeepentropyDrawing | undefined,
          pendingMovesRef.current,
          (id) => livePreviewSessionRef.current?.discard(id),
        );
        if (!next) continue;
        const current = manager.get(source.id);
        if (!current) manager.add(asLibraryDrawing(next));
        else if (!samePackageDrawing(current, next)) {
          manager.update(asLibraryDrawing(next));
        }
      }
      // Match MarketLens z-order while preserving the library's own rendering.
      const orderedIds = eligible
        .slice()
        .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
        .map((drawing) => drawing.id);
      for (const id of orderedIds.reverse()) manager.sendToBack(id);
    });
  }, [withStoreSync]);

  useEffect(() => {
    const { chart, series } = optionsRef.current;
    if (!chart || !series) return;
    let manager: DrawingManager;
    try {
      manager = new DrawingManager(chart, series as ISeriesApi<SeriesType>, {
        magnet: "off",
        bars: () => optionsRef.current.candles.map((bar) => ({
          time: bar.time as Time,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          volume: bar.volume,
        })),
        timeInfo: () => ({
          timeZone: optionsRef.current.timeZone,
          intraday: TF_SECONDS[optionsRef.current.timeframe] < 86400,
        }),
      });
    } catch (error) {
      console.error("Could not initialize lightweight-charts-drawing; keeping MarketLens drawing renderer active", error);
      return;
    }
    managerRef.current = manager;
    const unbindControlPoints = bindDeepentropyControlPoints(
      manager,
      chart.chartElement(),
      () => optionsRef.current.anchorBackground,
    );
    setManagerReady(true);

    const store = getDefaultStore();
    const livePreviewSession = createDeepentropyLivePreviewSession({
      context: () => ({
        symbol: store.get(symbolAtom),
        layoutId: store.get(drawingLayoutIdAtom),
        chartId: store.get(drawingChartIdAtom),
      }),
      getSourceDrawing: (id) =>
        store.get(drawingsAtom).find((drawing) => drawing.id === id),
      getCurrentDrawing: (id) =>
        manager.get(id) as unknown as DeepentropyDrawing | undefined,
      pendingMoves: pendingMovesRef.current,
      isSyncing: () => syncingRef.current,
    });
    livePreviewSessionRef.current = livePreviewSession;
    const livePreviewLifecycle = createDeepentropyLivePreviewLifecycle(
      livePreviewSession,
      flushMoves,
    );
    livePreviewLifecycleRef.current = livePreviewLifecycle;
    const offLivePreview = subscribeDeepentropyLivePreviewEvents(
      manager as unknown as Parameters<typeof subscribeDeepentropyLivePreviewEvents>[0],
      livePreviewSession,
      finishMoves,
    );

    const offAdd = manager.on("add", (libraryDrawing) => {
      if (syncingRef.current) return;
      const store = getDefaultStore();
      const existing = store.get(drawingsAtom).find((drawing) => drawing.id === libraryDrawing.id);
      if (existing) return;
      try {
        optionsRef.current.onAdd(fromDeepentropyDrawing(
          libraryDrawing as unknown as DeepentropyDrawing,
        ));
      } catch {
        // A package kind without a MarketLens mapping remains package-local;
        // the user's store is never polluted with an unknown tool id.
        manager.remove(libraryDrawing.id);
      }
    });
    const offRemove = manager.on("remove", (libraryDrawing) => {
      if (syncingRef.current) return;
      const source = getDefaultStore().get(drawingsAtom)
        .find((drawing) => drawing.id === libraryDrawing.id);
      if (source) optionsRef.current.onDelete(source);
    });
    const offSelection = manager.on("selection", (ids) => {
      if (syncingRef.current) return;
      const sourceIds = new Set(getDefaultStore().get(drawingsAtom).map((drawing) => drawing.id));
      const selected = [...new Set(ids)].filter((id) => sourceIds.has(id));
      const store = getDefaultStore();
      const current = [...store.get(selectedDrawingIdsAtom)];
      if (sameIds(current, selected)) return;
      withStoreSync(() => {
        store.set(selectedDrawingIdsAtom, new Set(selected));
        store.set(selectedDrawingIdAtom, selected.length === 1 ? selected[0] : null);
      });
    });
    syncDrawings(manager, optionsRef.current.drawings);
    withStoreSync(() => {
      manager.setStayInDrawingMode(optionsRef.current.keepDrawing);
      const kind = optionsRef.current.magnetEnabled && optionsRef.current.magnetMode !== "indicator"
        ? optionsRef.current.magnetMode
        : "off";
      manager.setMagnet(kind);
      const activeKind = deepentropySupportsTool(optionsRef.current.activeTool)
        ? deepentropyKindForTool(optionsRef.current.activeTool)
        : null;
      manager.setTool(activeKind as DrawingKind | null);
      const selection = [...optionsRef.current.selectedDrawingIds]
        .filter((id) => eligibleIdsFor(manager).has(id));
      manager.select(selection);
    });

    return () => {
      unbindControlPoints();
      livePreviewLifecycle.dispose();
      if (livePreviewLifecycleRef.current === livePreviewLifecycle) {
        livePreviewLifecycleRef.current = null;
      }
      if (livePreviewSessionRef.current === livePreviewSession) {
        livePreviewSessionRef.current = null;
      }
      offAdd();
      offLivePreview();
      offRemove();
      offSelection();
      manager.destroy();
      if (managerRef.current === manager) {
        managerRef.current = null;
        setManagerReady(false);
      }
    };
  }, [options.chart, options.series, finishMoves, flushMoves, syncDrawings, withStoreSync]);

  useEffect(() => managerRef.current?.redraw(), [options.anchorBackground]);

  useEffect(() => {
    const manager = managerRef.current;
    if (manager) syncDrawings(manager, options.drawings);
  }, [options.drawings, syncDrawings]);

  useEffect(() => {
    const manager = managerRef.current;
    if (!manager) return;
    withStoreSync(() => {
      const magnet = options.magnetEnabled && options.magnetMode !== "indicator"
        ? options.magnetMode
        : "off";
      manager.setMagnet(magnet);
      manager.setStayInDrawingMode(options.keepDrawing);
    });
  }, [options.keepDrawing, options.magnetEnabled, options.magnetMode, withStoreSync]);

  useEffect(() => {
    const manager = managerRef.current;
    if (!manager) return;
    const kind = shouldDelegateTool(options.activeTool, options.magnetEnabled, options.magnetMode)
      ? deepentropyKindForTool(options.activeTool)
      : null;
    withStoreSync(() => manager.setTool(kind as DrawingKind | null));
  }, [options.activeTool, options.magnetEnabled, options.magnetMode, withStoreSync]);

  useEffect(() => {
    const manager = managerRef.current;
    if (!manager) return;
    const ownedIds = new Set(
      options.drawings.filter(isDeepentropyDrawing).map((drawing) => drawing.id),
    );
    const selected = [...options.selectedDrawingIds]
      .filter((id) => ownedIds.has(id));
    if (sameIds(manager.selection(), selected)) return;
    withStoreSync(() => manager.select(selected));
  }, [options.drawings, options.selectedDrawingIds, options.activeTool, options.timeframe, withStoreSync]);

  const isDelegatedDrawing = useCallback(
    (drawing: Drawing) => managerReady && isDeepentropyDrawing(drawing),
    [managerReady],
  );
  const shouldDelegateToolRef = useCallback(
    (tool: DrawingTool) => Boolean(
      managerRef.current && shouldDelegateTool(tool, optionsRef.current.magnetEnabled, optionsRef.current.magnetMode),
    ),
    [],
  );
  const shouldDelegateCursor = useCallback(
    () => Boolean(managerRef.current?.hoveredId() || managerRef.current?.selection().length),
    [],
  );

  return {
    isDelegatedDrawing,
    shouldDelegateTool: shouldDelegateToolRef,
    shouldDelegateCursor,
  };
}

function shouldDelegateTool(
  tool: DrawingTool,
  magnetEnabled: boolean,
  magnetMode: "weak" | "strong" | "indicator",
): boolean {
  if (magnetEnabled && magnetMode === "indicator") return false;
  return deepentropySupportsTool(tool);
}

function eligibleIdsFor(manager: DrawingManager): Set<string> {
  return new Set(manager.drawings().map((drawing) => drawing.id));
}

