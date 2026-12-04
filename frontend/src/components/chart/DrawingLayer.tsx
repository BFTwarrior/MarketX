"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { UTCTimestamp } from "lightweight-charts";
import { Plus } from "lucide-react";
import { useChartCtx } from "./ChartContext";
import { useI18n } from "@/hooks/useI18n";
import { useAtomValue, useSetAtom, getDefaultStore } from "jotai";
import {
  candlesAtom,
  drawingsAtom,
  activeToolAtom,
  drawColorAtom,
  drawingChartIdAtom,
  drawingLayoutIdAtom,
  drawingToolPreferencesAtom,
  selectedDrawingIdAtom,
  selectedDrawingIdsAtom,
  addDrawingAtom,
  updateDrawingAtom,
  batchUpdateDrawingsAtom,
  selectDrawingAtom,
  toggleSelectDrawingAtom,
  removeDrawingAtom,
  duplicateDrawingAtom,
  setActiveToolAtom,
  setEditingDrawingAtom,
  selectAllAtom,
  symbolAtom,
  setSymbolAtom,
  timeframeAtom,
  setTimeframeAtom,
  resolvedChartTimeZoneAtom,
} from "@/store/chartStore";
import { TF_SECONDS, type Drawing, type Point } from "@/types";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import { resolveDrawingCreationDefaults } from "./drawing/settings/drawingToolPreferences";
import {
  effectiveMagnetMode,
  snapPointWithMagnetSources,
} from "./drawing/interaction/OhlcMagnetSnap";
import { getFrameClientRect } from "./drawing/interaction/FrameRectCache";
import { DrawingContextMenu } from "./DrawingContextMenu";
import { useDrawingRenderLoop } from "./drawing/useDrawingRenderLoop";
import { useShapeEditorPointerBridge } from "./drawing/useShapeEditorPointerBridge";
import { DrawingSettingsToolbar } from "./DrawingSettingsToolbar";
import {
  useDrawingInteractionManager,
  createRenderLoop,
} from "./drawing/engine/DrawingEngine";
import { useCommandHistory } from "./drawing/history/useCommandHistory";
import {
  CreateDrawingCommand,
  DeleteDrawingCommand,
  PropertyChangeCommand,
} from "./drawing/history/CommandManager";
import { installDrawingLayerTestHarness } from "./drawing/drawingLayerTestHarness";
import { TextEditor } from "./drawing/TextEditor";
import {
  TextEditSession,
  type TextEditOutcome,
} from "./drawing/interaction/TextEditSession";
import {
  positionHitDataCoversEntry,
  resolvePositionHit,
} from "./drawing/tools/positionHitResolution";
import { subscribeChartViewportEvents } from "./chartViewportEvents";
import { subscribeChartRender } from "./chartRenderSync";
import { setChartInteractionLocked } from "./chartInteractionLock";
import { visiblePriceScaleSide } from "./chartPriceScaleSide";
import {
  EMPTY_SELECTED_DRAWING_IDS,
  STANDALONE_TEXT_EDITOR_WIDTH,
  boundedTextEditorWidth,
  shapeTextEditorY,
} from "./drawing/drawingLayerGeometry";
import { uid } from "@/utils/id";
import type { DrawingInteractionTestHarness } from "./drawing/testing/testHarnessTypes";
import { reconcileDrawingLifecycle } from "./drawing/lifecycle/drawingLifecycle";
import {
  resolveSelectionTextOverlay,
  type SelectionTextOverlayTarget,
} from "./drawing/overlays/drawingOverlayTargets";
import { isDrawingVisibleAtTimeframe } from "./drawing/visibility/drawingIntervalVisibility";
import {
  drawingTimeToCoordinate,
  resolveCandleBarIntervalSeconds,
} from "./drawing/coordinates/drawingCoordinates";
import { mt5SymbolInfoAtom } from "@/store/mt5Store";
import { chartSettingsAtom } from "@/store/chartSettingsStore";
import { themeAtom } from "@/store/uiStore";
import { chartColors } from "./chartTheme";
import { useMarketSymbol } from "@/store/marketSymbolStore";
import {
  getMarketDataState,
  getRecentMarketTickCoverage,
  getRecentMarketTicks,
} from "@/store/marketDataStore";
import { loadCompleteVolumeProfileHistory } from "./drawing/data/volumeProfileHistory";
import { CursorModeOverlay } from "./drawing/CursorModeOverlay";
import {
  POSITION_DEFAULT_RISK_HEIGHT_PX,
  POSITION_DEFAULT_MIN_WIDTH_PX,
  positionBarCountForViewport,
  positionRiskDistanceForViewport,
  resolvePositionCreationTimeline,
  type PositionDrawingCreationOptions,
} from "./drawing/tools/positionCreation";
import { useDeepentropyDrawingBridge } from "./drawing/useDeepentropyDrawingBridge";

declare global {
  interface Window {
    __drawingInteractionTest?: DrawingInteractionTestHarness;
  }
}


export function DrawingLayer() {
  const ctx = useChartCtx();
  // Canvas chrome ("+ Add text") paints outside React, so the active language
  // travels with the render state and repaints the canvas when it changes.
  const { t, language } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawings = useAtomValue(drawingsAtom);
  const activeTool = useAtomValue(activeToolAtom);
  const drawColor = useAtomValue(drawColorAtom);
  // TradingView anchors are filled with the chart background; the shared
  // anchor renderer needs the resolved theme colour, not a CSS variable.
  const theme = useAtomValue(themeAtom);
  const anchorBackgroundRef = useRef(chartColors(theme).background);
  anchorBackgroundRef.current = chartColors(theme).background;
  const drawingToolPreferences = useAtomValue(drawingToolPreferencesAtom);
  const storeCandles = useAtomValue(candlesAtom);
  const candles = ctx?.candles ?? storeCandles;
  const selectedDrawingId = useAtomValue(selectedDrawingIdAtom);
  const selectedDrawingIds = useAtomValue(selectedDrawingIdsAtom);
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
    const chartStyle = useAtomValue(chartSettingsAtom).symbol.style;
  const timeZone = useAtomValue(resolvedChartTimeZoneAtom);
  const drawingLayoutId = useAtomValue(drawingLayoutIdAtom);
  const drawingChartId = useAtomValue(drawingChartIdAtom);
  const barIntervalSeconds = useMemo(
    () => resolveCandleBarIntervalSeconds(candles, TF_SECONDS[timeframe], 60),
    [candles, timeframe],
  );
  const mt5SymbolInfo = useAtomValue(mt5SymbolInfoAtom)[symbol];
  // Reactive: drawings must repaint when an async tick-size lookup changes the
  // symbol's price precision (annotation/Fib/range price labels read it).
  const catalog = useMarketSymbol(symbol);
  const marketContext = useMemo(() => {
    const tickSize = mt5SymbolInfo?.tickSize ?? mt5SymbolInfo?.point ?? catalog?.tickSize;
    const tickValue = mt5SymbolInfo?.tickValue;
    const pointValue =
      Number.isFinite(tickValue) && Number(tickValue) > 0 &&
      Number.isFinite(tickSize) && Number(tickSize) > 0
        ? Number(tickValue) / Number(tickSize)
        : 1;
    return {
      symbol,
      candles,
      timeZone,
      tickSize,
      pricePrecision: catalog?.pricePrecision ?? 2,
      pointValue,
    };
  }, [candles, catalog, mt5SymbolInfo, symbol, timeZone]);
  const visibleDrawings = useMemo(
      () => drawings.filter((drawing) => isDrawingVisibleAtTimeframe(drawing, timeframe, chartStyle)),
      [chartStyle, drawings, timeframe],
  );
  const interactionVisibleDrawingsCacheRef = useRef({
    drawings,
    timeframe,
    visibleDrawings,
  });
  interactionVisibleDrawingsCacheRef.current = {
    drawings,
    timeframe,
    visibleDrawings,
  };
  const addDrawing = useSetAtom(addDrawingAtom);
  const updateDrawing = useSetAtom(updateDrawingAtom);
  const batchUpdateDrawings = useSetAtom(batchUpdateDrawingsAtom);
  const selectDrawing = useSetAtom(selectDrawingAtom);
  const toggleSelectDrawing = useSetAtom(toggleSelectDrawingAtom);
  const removeDrawing = useSetAtom(removeDrawingAtom);
  const duplicateDrawing = useSetAtom(duplicateDrawingAtom);
  const setActiveTool = useSetAtom(setActiveToolAtom);
  const setSymbol = useSetAtom(setSymbolAtom);
  const setTimeframe = useSetAtom(setTimeframeAtom);
  const setEditingDrawing = useSetAtom(setEditingDrawingAtom);
  const selectAll = useSetAtom(selectAllAtom);

  const [textEditSession, setTextEditSession] = useState<TextEditSession | null>(null);

  const { manager: commandManager, commitMoves, undo, redo, execute } = useCommandHistory(
    addDrawing,
    removeDrawing,
    updateDrawing,
    batchUpdateDrawings,
  );
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const toX = useCallback((time: number) => {
    const chart = ctxRef.current?.chart;
    if (!chart) return null;
    const candles = ctxRef.current?.candles ?? getDefaultStore().get(candlesAtom);
    return drawingTimeToCoordinate(
      chart,
      candles,
      TF_SECONDS[getDefaultStore().get(timeframeAtom)],
      time,
    );
  }, []);
  const toY = useCallback(
    (price: number) =>
      ctxRef.current?.candleSeries.priceToCoordinate(price) ?? null,
    [],
  );
  // Imperatively freeze the chart's pan & zoom. Called synchronously the moment
  // a drag/draw begins (in the pointerdown handler) so the very first
  // pointermove of a *fast* drag can't leak through to the chart's
  // pressedMouseMove handler before React has a chance to run the effect below.
  const freezeChart = useCallback((busy: boolean) => {
    const chart = ctxRef.current?.chart;
    if (chart) setChartInteractionLocked(chart, "drawing-imperative", busy);
  }, []);
  const fromEvent = useCallback((e: PointerEvent): Point | null => {
    const c = ctxRef.current;
    const cv = canvasRef.current;
    if (!c || !cv) return null;
    const r = getFrameClientRect(cv);
    // The canvas, the chart container, and the time-scale pane all share the same
    // left edge and CSS-pixel width, so the local X maps 1:1 to a time-scale
    // coordinate. Do NOT rescale by timeScale().width() (which excludes the right
    // price axis) — that compresses every click's X and shifts hit-testing along
    // the line, making endpoint grabs miss and select the body instead. This
    // matches PriceChart's own coordinateToTime(localX) usage.
    const lx = e.clientX - r.left;
    const ly = e.clientY - r.top;
    const ts = c.chart.timeScale();
    let t = ts.coordinateToTime(lx) as number | null;
    const candles = ctxRef.current?.candles ?? getDefaultStore().get(candlesAtom);
    const firstTime = candles[0]?.time;
    const lastTime = candles[candles.length - 1]?.time;
    if (
      t == null ||
      (firstTime != null && lastTime != null && (t < firstTime || t > lastTime))
    ) {
      // Lightweight Charts may return either null or a wall-clock timestamp in
      // whitespace. Canonicalize both forms to timeframe-aligned logical bars
      // so time -> pixel is the exact inverse of this pointer projection.
      const logical = ts.coordinateToLogical(lx);
      if (logical != null && candles.length >= 2) {
        const lastIdx = candles.length - 1;
        const configuredInterval = resolveCandleBarIntervalSeconds(
          candles,
          TF_SECONDS[getDefaultStore().get(timeframeAtom)],
          60,
        );
        const observedInterval = candles[lastIdx].time - candles[lastIdx - 1].time;
        const interval = Number.isFinite(configuredInterval) && configuredInterval > 0
          ? configuredInterval
          : observedInterval;
        // Lightweight Charts logical indices are not guaranteed to start at
        // zero for our active candle slice. Anchor the inverse projection to a
        // candle's actual logical coordinate instead of assuming array index
        // === logical index; otherwise pre-history clicks can reproject far to
        // the left after creation.
        for (let index = lastIdx; index >= 0; index--) {
          const anchorX = ts.timeToCoordinate(candles[index].time as UTCTimestamp);
          if (anchorX == null) continue;
          const anchorLogical = ts.coordinateToLogical(anchorX);
          if (anchorLogical == null) continue;
          const barDelta = Math.round(logical - anchorLogical);
          t = candles[index].time + barDelta * interval;
          break;
        }
      }
    }
    const p = c.candleSeries.coordinateToPrice(ly);
    if (t == null || p == null) return null;
    return { time: t as number, price: p };
  }, []);
  const snapPoint = useCallback(
    (point: Point, tool: Drawing["tool"], event: PointerEvent): Point => {
      if (!getDrawingToolManifestEntry(tool).magnetEligible) return point;
      const mode = effectiveMagnetMode(
        drawingToolPreferences.magnetEnabled,
        drawingToolPreferences.magnetMode,
        event.ctrlKey || event.metaKey,
      );
      if (!mode) return point;
      return snapPointWithMagnetSources({
        point,
        candles,
        indicators: ctx?.indicatorPoints ?? [],
        mode,
        snapToIndicators: drawingToolPreferences.snapToIndicators,
        toX,
        toY,
      }).point;
    },
    [candles, ctx?.indicatorPoints, drawingToolPreferences.magnetEnabled, drawingToolPreferences.magnetMode, drawingToolPreferences.snapToIndicators, toX, toY],
  );

  const stateRef = useRef({
    drawings: [] as Drawing[],
    visibleDrawings: [] as Drawing[],
    activeTool: "crosshair" as Drawing["tool"],
    drawColor: "#2962ff",
    drawingToolPreferences,
    candles,
    symbol,
    timeframe,
    barIntervalSeconds,
    marketContext,
    language,
    adapterContext: {
      tickSize: marketContext.tickSize,
      barIntervalSeconds,
      barSpacing: ctx?.chart.timeScale().options().barSpacing,
      candles: marketContext.candles,
    },
    drawingsLocked: false,
    ctxReady: false,
    drawingsHidden: false,
    selectedDrawingId: null as string | null,
    selectedDrawingIds: new Set<string>(),
  });
  stateRef.current = {
      ctxReady: !!ctx,
    drawings,
    visibleDrawings,
    activeTool,
    drawColor,
    drawingToolPreferences,
    candles,
    symbol,
    timeframe,
    barIntervalSeconds,
    marketContext,
    language,
    adapterContext: {
      tickSize: marketContext.tickSize,
      barIntervalSeconds,
      barSpacing: ctx?.chart.timeScale().options().barSpacing,
      candles: marketContext.candles,
    },
    drawingsLocked: false,
    drawingsHidden: false,
    selectedDrawingId,
    selectedDrawingIds,
  };

  useEffect(() => {
    if (selectedDrawingId && !visibleDrawings.some((drawing) => drawing.id === selectedDrawingId)) {
      selectDrawing(null);
    }
  }, [selectDrawing, selectedDrawingId, visibleDrawings]);

  const markDirtyRef = useRef<() => void>(() => {});
  const addDrawingWithHistory = useCallback(
    (d: Drawing) => {
      // `execute()` runs the command immediately (CreateDrawingCommand.execute()
      // calls addDrawing itself) and records it for undo — do NOT also call
      // addDrawing(d) directly here, or every new drawing gets inserted twice
      // under the same id (confirmed via a real repro: two identical entries
      // with an identical id in the persisted drawings array).
      let positionCreation: PositionDrawingCreationOptions | undefined;
      if (
        getDrawingToolManifestEntry(d.tool).positionSide &&
        d.points.length === 1 &&
        d.points[0]
      ) {
        const chartContext = ctxRef.current;
        const canvasRect = canvasRef.current?.getBoundingClientRect();
        const entry = d.points[0].price;
        const entryY = chartContext?.candleSeries.priceToCoordinate(entry);
        const barSpacing = chartContext?.chart.timeScale().options().barSpacing;
        const entryX = toX(d.points[0].time);
        const availableRightWidth = canvasRect && entryX != null
          ? Math.max(1, canvasRect.width - entryX - 12)
          : undefined;
        const barCount = positionBarCountForViewport(
          barSpacing,
          POSITION_DEFAULT_MIN_WIDTH_PX,
          availableRightWidth,
        );
        const creationBarIntervalSeconds = resolveCandleBarIntervalSeconds(
          chartContext?.candles ?? [],
          TF_SECONDS[getDefaultStore().get(timeframeAtom)],
          60,
        );
        const timeline = resolvePositionCreationTimeline(
          d.points[0].time,
          creationBarIntervalSeconds,
          barCount,
          chartContext?.candles ?? [],
        );
        let riskPriceDistance: number | undefined;
        if (
          chartContext &&
          canvasRect &&
          entryY != null &&
          Number.isFinite(entryY)
        ) {
          const symmetricRoom = Math.max(
            0,
            Math.min(entryY, canvasRect.height - entryY),
          );
          if (symmetricRoom > 0) {
            const riskHeightPx = Math.max(
              1,
              Math.min(POSITION_DEFAULT_RISK_HEIGHT_PX, symmetricRoom * 0.55),
            );
            riskPriceDistance = positionRiskDistanceForViewport(
              entry,
              chartContext.candleSeries.coordinateToPrice(entryY - riskHeightPx),
              chartContext.candleSeries.coordinateToPrice(entryY + riskHeightPx),
            );
          }
        }
        positionCreation = {
          barCount,
          riskPriceDistance,
          entryTime: timeline.entryTime,
          rightEdgeTime: timeline.rightEdgeTime,
        };
      }
      const addForCommand = (drawing: Drawing) => addDrawing(
        positionCreation ? { drawing, positionCreation } : drawing,
      );
      execute(new CreateDrawingCommand(addForCommand, removeDrawing, d));
    },
    [addDrawing, removeDrawing, execute, toX],
  );
  const scheduleRedraw = useCallback(() => {
    markDirtyRef.current();
  }, []);
  const textEditSessionRef = useRef(textEditSession);
  textEditSessionRef.current = textEditSession;
  const applyTextEditOutcome = useCallback(
    (outcome: TextEditOutcome) => {
      if (outcome.kind === "create") {
        removeDrawing(outcome.placeholderId);
        execute(new CreateDrawingCommand(addDrawing, removeDrawing, outcome.drawing));
      } else if (outcome.kind === "update") {
        execute(
          new PropertyChangeCommand(
            updateDrawing,
            outcome.drawingId,
            { text: outcome.newText },
            { text: outcome.oldText },
          ),
        );
      } else if (outcome.kind === "cancel-create") {
        removeDrawing(outcome.placeholderId);
      }
      setTextEditSession(null);
      scheduleRedraw();
    },
    [addDrawing, execute, removeDrawing, scheduleRedraw, updateDrawing],
  );
  const commitTextEdit = useCallback(() => {
    const session = textEditSessionRef.current;
    if (!session) return false;
    applyTextEditOutcome(session.finish(session.draftText, false));
    return true;
  }, [applyTextEditOutcome]);
  const commitTextEditRef = useRef(commitTextEdit);
  commitTextEditRef.current = commitTextEdit;
  const previousSymbolRef = useRef(symbol);
  useEffect(() => {
    if (previousSymbolRef.current !== symbol && textEditSessionRef.current) {
      applyTextEditOutcome(textEditSessionRef.current.cancel());
    }
    previousSymbolRef.current = symbol;
  }, [applyTextEditOutcome, symbol]);
  useEffect(
    () => () => {
      const session = textEditSessionRef.current;
      if (session?.editorKind === "standalone") removeDrawing(session.drawingId);
    },
    [removeDrawing],
  );

  // Handle Text tool placement: create an empty drawing and show inline editor.
  const handleTextPlace = useCallback(
    (tool: Drawing["tool"], point: Point, color: string) => {
      const canvas = canvasRef.current;
      if (!canvas || !ctx) return;
      const id = uid("dw");
      const x =
        ctx.chart.timeScale().timeToCoordinate(point.time as UTCTimestamp) ?? 0;
      const y = ctx.candleSeries.priceToCoordinate(point.price) ?? 0;
      const drawing: Drawing = {
        ...resolveDrawingCreationDefaults(
          tool,
          drawingToolPreferences.toolDefaults[tool],
          color,
        ),
        id,
        tool,
        points: [point],
        text: "",
      } as Drawing;
      addDrawing(drawing);
      setTextEditSession(TextEditSession.standalone(drawing, { x, y }));
    },
    [ctx, addDrawing, drawingToolPreferences.toolDefaults],
  );

  const zoomToArea = useCallback((area: { left: number; top: number; right: number; bottom: number }) => {
    const chart = ctxRef.current?.chart;
    if (!chart) return;
    const timeScale = chart.timeScale();
    const visibleLogical = timeScale.getVisibleLogicalRange();
    const leftLogical = timeScale.coordinateToLogical(area.left);
    const rightLogical = timeScale.coordinateToLogical(area.right);
    if (visibleLogical && leftLogical != null && rightLogical != null && Math.abs(rightLogical - leftLogical) >= 1) {
      timeScale.setVisibleLogicalRange({
        from: Math.min(leftLogical, rightLogical),
        to: Math.max(leftLogical, rightLogical),
      });
    }
    const series = ctxRef.current?.candleSeries;
    if (!series) return;
    const topPrice = series.coordinateToPrice(area.top);
    const bottomPrice = series.coordinateToPrice(area.bottom);
    if (topPrice != null && bottomPrice != null && Math.abs(bottomPrice - topPrice) > 0) {
      chart.priceScale(visiblePriceScaleSide(chart)).setVisibleRange({
        from: Math.min(topPrice, bottomPrice),
        to: Math.max(topPrice, bottomPrice),
      });
    }
  }, []);

  // The package bridge is mounted before the legacy event hooks so its chart
  // primitive and ownership guards are ready before either engine receives a
  // user gesture. The MarketLens store remains authoritative for persistence,
  // replay, collaboration, and undo/redo.
  const deepentropyBridge = useDeepentropyDrawingBridge({
    chart: ctx?.chart ?? null,
    series: ctx?.candleSeries ?? null,
    candles,
    drawings,
    selectedDrawingIds,
    activeTool,
    timeframe,
    timeZone,
    anchorBackground: anchorBackgroundRef.current,
    magnetEnabled: drawingToolPreferences.magnetEnabled,
    magnetMode: drawingToolPreferences.magnetMode,
    keepDrawing: drawingToolPreferences.keepDrawing,
    onAdd: (drawing) => {
      const defaults = resolveDrawingCreationDefaults(
        drawing.tool,
        drawingToolPreferences.toolDefaults[drawing.tool],
        drawColor,
      );
      addDrawingWithHistory({ ...drawing, ...defaults, id: drawing.id, tool: drawing.tool, points: drawing.points });
    },
    onDelete: (drawing) => {
      execute(new DeleteDrawingCommand(addDrawing, removeDrawing, drawing));
    },
    commitMoves,
  });
  const { isDelegatedDrawing } = deepentropyBridge;
  const isDelegatedDrawingRef = useRef(isDelegatedDrawing);
  isDelegatedDrawingRef.current = isDelegatedDrawing;

  // The render loop is dirty-driven: it only repaints when markDirty() is called.
  // Store mutations that bypass the interaction manager — delete (keyboard/menu),
  // undo/redo, color change, lock/hide, selection change — update `drawings` but
  // would otherwise not repaint until the next pan/tick. Force a repaint whenever
  // any render-relevant store state changes so the canvas updates immediately.
  useEffect(() => {
    markDirtyRef.current();
  }, [
    drawings,
    visibleDrawings,
    selectedDrawingId,
    selectedDrawingIds,
    drawColor,
    activeTool,
    symbol,
    timeframe,
    marketContext,
    language,
    textEditSession?.drawingId,
  ]);

  useShapeEditorPointerBridge({
    canvasRef,
    commitTextEditRef,
    textEditSessionRef,
  });

  const {
    machine,
    cursorStyle,
    ctxMenu,
    setCtxMenu,
    reset,
    machineRef,
    livePointsRef,
    drawingIdRef,
    hoveredIdRef,
    hoveredAnchorIndexRef,
    hoveredDrawingId,
    lineTextHintOwner,
  } = useDrawingInteractionManager({
    canvasRef,
    fromEvent,
    toX,
    toY,
    getState: (options) => {
      // Toolbar/Jotai writes are synchronous, while the React render that
      // refreshes stateRef may be deferred until after a fast mouse/touch tap.
      // Read creation inputs directly at the pointer boundary so the first
      // chart event after selecting a tool cannot observe the previous tool.
      const store = getDefaultStore();
      const currentTimeframe = store.get(timeframeAtom);
      const currentSymbol = store.get(symbolAtom);
      const currentDrawings = store.get(drawingsAtom);
      const visibleCache = interactionVisibleDrawingsCacheRef.current;
      const currentVisibleDrawings =
        visibleCache.drawings === currentDrawings &&
        visibleCache.timeframe === currentTimeframe
          ? visibleCache.visibleDrawings
          : currentDrawings.filter((drawing) =>
              isDrawingVisibleAtTimeframe(drawing, currentTimeframe),
            );
      if (
        visibleCache.drawings !== currentDrawings ||
        visibleCache.timeframe !== currentTimeframe
      ) {
        interactionVisibleDrawingsCacheRef.current = {
          drawings: currentDrawings,
          timeframe: currentTimeframe,
          visibleDrawings: currentVisibleDrawings,
        };
      }
      const snapshotData = options?.includeSnapshotData
        ? getMarketDataState()
        : undefined;
      return {
        ...stateRef.current,
        activeTool: store.get(activeToolAtom),
        drawColor: store.get(drawColorAtom),
        drawingToolPreferences: store.get(drawingToolPreferencesAtom),
        drawings: currentVisibleDrawings,
        visibleDrawings: currentVisibleDrawings,
        selectedDrawingId: store.get(selectedDrawingIdAtom),
        selectedDrawingIds: store.get(selectedDrawingIdsAtom),
        candles: ctxRef.current?.candles ?? store.get(candlesAtom),
        symbol: currentSymbol,
        timeframe: currentTimeframe,
        cachedCandles: snapshotData?.candles,
        recentTicks: options?.includeSnapshotData
          ? getRecentMarketTicks(currentSymbol)
          : undefined,
        recentTickCoverage: options?.includeSnapshotData
          ? getRecentMarketTickCoverage(currentSymbol)
          : undefined,
        adapterContext: {
          tickSize: stateRef.current.marketContext.tickSize,
          barIntervalSeconds: resolveCandleBarIntervalSeconds(
            ctxRef.current?.candles ?? store.get(candlesAtom),
            TF_SECONDS[currentTimeframe],
            60,
          ),
          barSpacing: ctxRef.current?.chart.timeScale().options().barSpacing,
          candles: ctxRef.current?.candles ?? store.get(candlesAtom),
        },
        // Pane box (no time-axis strip): TradingView's vertical line keeps its
        // square handle at `pane.height() / 2`, so hit testing needs the same
        // measurement the renderer uses. `0` means "not measured yet" — pass
        // `undefined` then, so adapters fall back instead of placing the handle
        // at y = 0 (which made the vertical line's handle ungrabbable for a frame).
        paneHeight: (() => {
          const height = ctxRef.current?.chart
            .panes()[0]
            ?.getHTMLElement()
            ?.getBoundingClientRect().height;
          return Number.isFinite(height) && (height ?? 0) > 0 ? height : undefined;
        })(),
      };
    },
    loadVolumeProfileHistory: loadCompleteVolumeProfileHistory,
    addDrawing: addDrawingWithHistory,
    updateDrawing,
    removeDrawing,
    selectDrawing,
    toggleSelectDrawing,
    setActiveTool,
    scheduleRedraw,
    commitMoves,
    executeCommand: execute,
    undo,
    redo,
    selectAll,
    duplicateDrawing,
    openDrawingSettings: (id) => {
      const drawing = stateRef.current.drawings.find((d) => d.id === id);
      if (!drawing) return;
      // Text-family objects edit their contents inline on double-click, while
      // their paint settings remain available from the toolbar Settings button.
      if (
        drawing.tool === "text" ||
        drawing.tool === "note" ||
        drawing.tool === "comment" ||
        drawing.tool === "callout"
      ) {
        const point = drawing.points[0];
        const x = point ? toX(point.time) : null;
        const y = point ? toY(point.price) : null;
        if (x != null && y != null) {
          setTextEditSession(
            drawing.tool === "callout"
              ? TextEditSession.attached(drawing, "shape-center")
              : TextEditSession.edit(drawing, { x, y }),
          );
          return;
        }
      }
      setEditingDrawing(id);
    },
    onTextPlace: handleTextPlace,
    snapPoint,
    freezeChart,
    shouldDelegateTool: deepentropyBridge.shouldDelegateTool,
    isDelegatedDrawing: deepentropyBridge.isDelegatedDrawing,
    shouldDelegateCursor: deepentropyBridge.shouldDelegateCursor,
    cancellationKey: `${symbol}:${drawingLayoutId}:${drawingChartId}`,
  });

  // Test surface only; it never runs in a production build and lives in its own
  // module so this component body stays about rendering and orchestration.
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    return installDrawingLayerTestHarness({
      canvasRef,
      ctxRef,
      stateRef,
      machineRef,
      commandManager,
      toX,
      toY,
      fromEvent,
      removeDrawing,
      selectDrawing,
      reset,
      applyActiveTool: setActiveTool,
      applySymbol: setSymbol,
      applyTimeframe: setTimeframe,
    });
  }, [commandManager, fromEvent, machineRef, removeDrawing, reset, selectDrawing, setActiveTool, setSymbol, setTimeframe, toX, toY]);

  // While a drawing is being created or dragged/resized, freeze the chart's
  // pan & zoom. Otherwise a fast pointer move leaks through to the chart's
  // pressedMouseMove handler and scrolls the view ("view jump"). The freeze is
  // applied *synchronously* at pointerdown via `freezeChart` (see the manager)
  // to win the race against the first leaked pointermove of a fast drag; this
  // effect is the reconciling backstop that restores full pan/zoom the instant
  // the interaction returns to Idle.
  useEffect(() => {
    const chart = ctxRef.current?.chart;
    if (!chart) return;
    const busy = machine.state !== "Idle";
    setChartInteractionLocked(chart, "drawing-state", busy);
    return () => setChartInteractionLocked(chart, "drawing-state", false);
  }, [machine.state]);

  useDrawingRenderLoop({
    ctx,
    canvasRef,
    ctxRef,
    drawingIdRef,
    hoveredIdRef,
    hoveredAnchorIndexRef,
    anchorBackgroundRef,
    isDelegatedDrawingRef,
    livePointsRef,
    machineRef,
    markDirtyRef,
    stateRef,
    textEditSessionRef,
    toX,
    toY,
    applyTextEditOutcome,
    selectDrawing,
    updateDrawing,
  });

  // Capability-contributed selection text overlays. Hidden while geometry is
  // transient so the editor never detaches from the committed drawing.
  const shapeLabelTarget = machine.state === "Idle"
    ? resolveSelectionTextOverlay(
        visibleDrawings,
        selectedDrawingId,
        "shape-center",
        toX,
        toY,
      )
    : null;
  const shapeTextEditorTarget =
    textEditSession?.editorKind === "shape-center"
      ? resolveSelectionTextOverlay(
          visibleDrawings,
          textEditSession.drawingId,
          "shape-center",
          toX,
          toY,
        )
      : null;
  const trendLineTextTarget = machine.state === "Idle"
    ? resolveSelectionTextOverlay(
        visibleDrawings,
        selectedDrawingId,
        "line-midpoint",
        toX,
        toY,
      )
    : null;
  // Keep the blank "+ Add text" hit target offset from the line centerline so
  // dragging along the body or middle handle is never intercepted.
  const offsetBlankTextTarget = !trendLineTextTarget?.drawing.text?.trim();
  const trendLineTextEditorTarget =
    textEditSession?.editorKind === "line-midpoint"
      ? resolveSelectionTextOverlay(
          visibleDrawings,
          textEditSession.drawingId,
          "line-midpoint",
          toX,
          toY,
        )
      : null;
  const overlayViewport = {
    width: canvasRef.current?.getBoundingClientRect().width ?? 0,
    height: canvasRef.current?.getBoundingClientRect().height ?? 0,
    market: marketContext,
    language,
  };
  const axisPriceTextTarget = machine.state === "Idle"
    ? resolveSelectionTextOverlay(
        visibleDrawings,
        selectedDrawingId,
        "axis-price",
        toX,
        toY,
        overlayViewport,
      )
    : null;
  const axisTimeTextTarget = machine.state === "Idle"
    ? resolveSelectionTextOverlay(
        visibleDrawings,
        selectedDrawingId,
        "axis-time",
        toX,
        toY,
        overlayViewport,
      )
    : null;
  const axisPriceTextEditorTarget =
    textEditSession?.editorKind === "axis-price"
      ? resolveSelectionTextOverlay(
          visibleDrawings,
          textEditSession.drawingId,
          "axis-price",
          toX,
          toY,
          overlayViewport,
        )
      : null;
  const axisTimeTextEditorTarget =
    textEditSession?.editorKind === "axis-time"
      ? resolveSelectionTextOverlay(
          visibleDrawings,
          textEditSession.drawingId,
          "axis-time",
          toX,
          toY,
          overlayViewport,
        )
      : null;

  return (
    <>
      <canvas
        ref={canvasRef}
        data-drawing-canvas
        className="absolute inset-0 h-full w-full"
        style={{ cursor: cursorStyle, pointerEvents: "none", zIndex: 5 }}
      />
      <CursorModeOverlay
        activeTool={activeTool}
        color={drawColor}
        canvasRef={canvasRef}
        cursorStyle={cursorStyle}
        onZoomArea={zoomToArea}
      />
      {!textEditSession && (
        <DrawingSettingsToolbar
          hoveredDrawingId={hoveredDrawingId}
          onEditText={(drawingId) => {
            const drawing = stateRef.current.drawings.find((item) => item.id === drawingId);
            if (!drawing) return;
            const point = drawing.points[0];
            const x = point ? toX(point.time) : null;
            const y = point ? toY(point.price) : null;
            if (drawing.tool === "callout") {
              setTextEditSession(TextEditSession.attached(drawing, "shape-center"));
              return;
            }
            if (drawing.tool === "text" || drawing.tool === "note" || drawing.tool === "comment") {
              if (x != null && y != null) {
                setTextEditSession(TextEditSession.edit(drawing, { x, y }));
              }
              return;
            }
            const entry = getDrawingToolManifestEntry(drawing.tool);
            const editorKind = entry.selectionTextEditor ??
              (entry.styleFamily === "shape" ? "shape-center" : null);
            if (editorKind) {
              setTextEditSession(TextEditSession.attached(drawing, editorKind));
            }
          }}
        />
      )}
      {ctxMenu && (
        <DrawingContextMenu state={ctxMenu} onClose={() => setCtxMenu(null)} />
      )}
      {shapeLabelTarget && textEditSession?.editorKind !== "shape-center" && (
        <button
          type="button"
          data-chart-ui
          aria-label={shapeLabelTarget.drawing.text ? t("drawing.editText") : t("drawing.addText")}
          title={shapeLabelTarget.drawing.text ? t("drawing.editText") : t("drawing.addText")}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() =>
            setTextEditSession(
              TextEditSession.attached(shapeLabelTarget.drawing, "shape-center"),
            )
          }
          className={
            shapeLabelTarget.drawing.text
              ? "absolute z-10 -translate-x-1/2 -translate-y-1/2 cursor-text"
              : "absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-sm px-2 py-1 text-[12px] text-ink-muted hover:bg-terminal-hover/70 hover:text-ink"
          }
          style={{
            left: shapeLabelTarget.x,
            top: shapeLabelTarget.y,
            width: shapeLabelTarget.drawing.text
              ? Math.min(shapeLabelTarget.width, 160)
              : undefined,
            height: shapeLabelTarget.drawing.text ? 22 : undefined,
            pointerEvents: "auto",
          }}
        >
          {!shapeLabelTarget.drawing.text && (
            <>
              <Plus size={13} /> {t("drawing.addText")}
            </>
          )}
        </button>
      )}
      {trendLineTextTarget && (!offsetBlankTextTarget || lineTextHintOwner === trendLineTextTarget.drawing.id) &&
        textEditSession?.editorKind !== "line-midpoint" && (
        <button
          type="button"
          data-chart-ui
          aria-label={
            trendLineTextTarget.drawing.text
              ? t("drawing.editText")
              : t("drawing.addText")
          }
          title={
            trendLineTextTarget.drawing.text
              ? t("drawing.editText")
              : t("drawing.addText")
          }
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() =>
            setTextEditSession(
              TextEditSession.attached(
                trendLineTextTarget.drawing,
                "line-midpoint",
              ),
            )
          }
          className="absolute z-10 flex cursor-text items-center justify-center gap-1 whitespace-nowrap"
          style={{
            left: trendLineTextTarget.x,
            top: trendLineTextTarget.y,
            width: trendLineTextTarget.drawing.text
              ? Math.max(
                  72,
                  Math.min(trendLineTextTarget.drawing.text.length * 7 + 24, 220),
                )
              : 104,
            height: 24,
            color: trendLineTextTarget.drawing.textColor || trendLineTextTarget.drawing.color,
            fontSize: trendLineTextTarget.drawing.fontSize ?? 12,
            // Lift empty add-text targets 14px off the centerline so middle
            // handles and line-body drags stay clear.
            transform: offsetBlankTextTarget
              ? `translate(-50%, -50%) rotate(${trendLineTextTarget.angle}deg) translate(0px, -14px)`
              : `translate(-50%, -50%) rotate(${trendLineTextTarget.angle}deg)`,
            pointerEvents: "auto",
            background: "transparent",
          }}
        >
          {offsetBlankTextTarget && (
            <span aria-hidden="true" className="inline-flex items-center gap-1 opacity-50">
              <Plus size={12} /> {t("drawing.addText")}
            </span>
          )}
        </button>
      )}
      {axisPriceTextTarget && textEditSession?.editorKind !== "axis-price" && (
        <button
          type="button"
          data-chart-ui
          aria-label={axisPriceTextTarget.drawing.text ? t("drawing.editPriceLineText") : t("drawing.addPriceLineText")}
          title={axisPriceTextTarget.drawing.text ? t("drawing.editPriceLineText") : t("drawing.addPriceLineText")}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() =>
            setTextEditSession(
              TextEditSession.attached(axisPriceTextTarget.drawing, "axis-price"),
            )
          }
          className="absolute z-10 cursor-text"
          style={{
            left: axisPriceTextTarget.x,
            top: axisPriceTextTarget.y,
            width: axisPriceTextTarget.width,
            height: axisPriceTextTarget.height ?? 20,
            transform: "translate(-50%, -50%)",
            pointerEvents: "auto",
            background: "transparent",
          }}
        />
      )}
      {axisTimeTextTarget && textEditSession?.editorKind !== "axis-time" && (
        <button
          type="button"
          data-chart-ui
          aria-label={axisTimeTextTarget.drawing.text ? t("drawing.editTimeLineText") : t("drawing.addTimeLineText")}
          title={axisTimeTextTarget.drawing.text ? t("drawing.editTimeLineText") : t("drawing.addTimeLineText")}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() =>
            setTextEditSession(
              TextEditSession.attached(axisTimeTextTarget.drawing, "axis-time"),
            )
          }
          className="absolute z-10 cursor-text"
          style={{
            left: axisTimeTextTarget.x,
            top: axisTimeTextTarget.y,
            width: axisTimeTextTarget.width,
            height: axisTimeTextTarget.height ?? 20,
            transform: "translate(-50%, -50%)",
            pointerEvents: "auto",
            background: "transparent",
          }}
        />
      )}
      {textEditSession?.editorKind === "shape-center" && shapeTextEditorTarget && (
        <TextEditor
          key={textEditSession.drawingId}
          initialText={textEditSession.initialText}
          x={shapeTextEditorTarget.x}
          y={shapeTextEditorY(shapeTextEditorTarget)}
          width={boundedTextEditorWidth(shapeTextEditorTarget.width - 12, 72)}
          fontSize={shapeTextEditorTarget.drawing.fontSize ?? 14}
          fontWeight={shapeTextEditorTarget.drawing.bold ? 700 : 400}
          italic={shapeTextEditorTarget.drawing.italic}
          color={
            shapeTextEditorTarget.drawing.textColor ||
            shapeTextEditorTarget.drawing.color
          }
          textAlign={shapeTextEditorTarget.drawing.textHAlign ?? "center"}
          onDraftChangeAction={(text) => {
            setTextEditSession((current) => current?.withDraft(text) ?? null);
          }}
          onSaveAction={(text) => {
            applyTextEditOutcome(textEditSession.finish(text));
          }}
          onCancelAction={() => {
            applyTextEditOutcome(textEditSession.cancel());
          }}
        />
      )}
      {textEditSession?.editorKind === "line-midpoint" && trendLineTextEditorTarget && (
        <TextEditor
          key={textEditSession.drawingId}
          initialText={textEditSession.initialText}
          x={trendLineTextEditorTarget.x}
          y={trendLineTextEditorTarget.y}
          width={boundedTextEditorWidth(trendLineTextEditorTarget.width, 104)}
          angle={trendLineTextEditorTarget.angle}
          offsetY={-7}
          fontSize={trendLineTextEditorTarget.drawing.fontSize ?? 12}
          fontWeight={trendLineTextEditorTarget.drawing.bold ? 700 : 400}
          italic={
            trendLineTextEditorTarget.drawing.italic ||
            !textEditSession.initialText.trim()
          }
          color={
            trendLineTextEditorTarget.drawing.textColor ||
            trendLineTextEditorTarget.drawing.color
          }
          onDraftChangeAction={(text) => {
            setTextEditSession((current) => current?.withDraft(text) ?? null);
          }}
          onSaveAction={(text) => {
            applyTextEditOutcome(textEditSession.finish(text));
          }}
          onCancelAction={() => {
            applyTextEditOutcome(textEditSession.cancel());
          }}
        />
      )}
      {textEditSession?.editorKind === "axis-price" && axisPriceTextEditorTarget && (
        <TextEditor
          key={textEditSession.drawingId}
          initialText={textEditSession.initialText}
          x={axisPriceTextEditorTarget.x}
          y={axisPriceTextEditorTarget.y}
          width={boundedTextEditorWidth(axisPriceTextEditorTarget.width, 36)}
          fontSize={11}
          fontWeight={600}
          color="#fff"
          onDraftChangeAction={(text) => {
            setTextEditSession((current) => current?.withDraft(text) ?? null);
          }}
          onSaveAction={(text) => {
            applyTextEditOutcome(textEditSession.finish(text));
          }}
          onCancelAction={() => {
            applyTextEditOutcome(textEditSession.cancel());
          }}
        />
      )}
      {textEditSession?.editorKind === "axis-time" && axisTimeTextEditorTarget && (
        <TextEditor
          key={textEditSession.drawingId}
          initialText={textEditSession.initialText}
          x={axisTimeTextEditorTarget.x}
          y={axisTimeTextEditorTarget.y}
          width={boundedTextEditorWidth(axisTimeTextEditorTarget.width, 36)}
          fontSize={11}
          fontWeight={600}
          color="#fff"
          onDraftChangeAction={(text) => {
            setTextEditSession((current) => current?.withDraft(text) ?? null);
          }}
          onSaveAction={(text) => {
            applyTextEditOutcome(textEditSession.finish(text));
          }}
          onCancelAction={() => {
            applyTextEditOutcome(textEditSession.cancel());
          }}
        />
      )}
      {textEditSession?.editorKind === "standalone" && textEditSession.screenPoint && (
        <TextEditor
          key={textEditSession.drawingId}
          initialText={textEditSession.initialText}
          x={
            textEditSession.screenPoint.x +
            STANDALONE_TEXT_EDITOR_WIDTH / 2
          }
          y={textEditSession.screenPoint.y}
          width={STANDALONE_TEXT_EDITOR_WIDTH}
          fontSize={textEditSession.drawing.fontSize ?? 13}
          fontWeight={textEditSession.drawing.bold ? 700 : 400}
          italic={textEditSession.drawing.italic}
          color={
            textEditSession.drawing.textColor ||
            textEditSession.drawing.color
          }
          textAlign={textEditSession.drawing.textHAlign ?? "left"}
          multiline
          onDraftChangeAction={(text) => {
            setTextEditSession((current) => current?.withDraft(text) ?? null);
          }}
          onSaveAction={(text) => {
            applyTextEditOutcome(textEditSession.finish(text));
          }}
          onCancelAction={() => {
            applyTextEditOutcome(textEditSession.cancel());
          }}
        />
      )}
    </>
  );
}
