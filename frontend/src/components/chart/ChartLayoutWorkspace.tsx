"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import type { IChartApi } from "lightweight-charts";
import { getDefaultStore, useAtomValue, useSetAtom } from "jotai";
import { Loader2 } from "lucide-react";
import { workspaceReadyAtom } from "@/store/authStore";
import {
  drawingsAtom,
  drawingLayoutIdAtom,
  getCachedDrawingsForContext,
  indicatorsAtom,
  crosshairAtom,
  setEditingDrawingAtom,
  setEditingIndicatorAtom,
  symbolAtom,
  timeframeAtom,
  resolvedChartTimeZoneAtom,
  loadingAtom,
  setCandlesAtom,
} from "@/store/chartStore";
import {
  activeChartSlotAtom,
  chartSymbolDropPreviewAtom,
  chartLayoutPresetAtom,
  chartPanesAtom,
  replayLayoutModeAtom,
  syncActiveChartPaneAtom,
  visibleChartSlots,
  type ChartPaneState,
} from "@/store/replayLayoutStore";
import { activateChartPaneAtom, isCurrentPaneProjection } from "@/store/chartPaneCommands";
import { createPaneHoverIntent, type PaneHoverIntent } from "./paneHoverIntent";
import { replaySelectionModeAtom } from "@/store/replayUiState";
import { useCandles } from "@/hooks/useCandles";
import { useChartSeries } from "@/hooks/useChartSeries";
import { useMarketData } from "@/hooks/useMarketData";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { getMarketDataState } from "@/store/marketDataStore";
import { marketSymbolsAtom, useMarketSymbol } from "@/store/marketSymbolStore";
import { useSymbolTickSize } from "@/hooks/useSymbolTickSize";
import { logAtom } from "@/store/uiStore";
import { getMarketDataService } from "@/services/market-data/MarketDataService";
import { getHistoricalDataService } from "@/services/market-data/HistoricalDataService";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { appLanguageAtom } from "@/store/localeStore";
import { translate } from "@/i18n/localization";
import { historyPageBars, initialHistoryBars } from "@/services/market-data/historyPolicy";
import { paneHistoryRetryDelayMs } from "./paneHistoryRetryPolicy";
import {
  canPublishMt5HistoryPage,
  mt5HistoryFreshnessError,
} from "@/services/market-data/mt5HistoryFreshness";
import { cn } from "@/utils/cn";
import type { Candle, LoadMoreHistoryResult } from "@/types";
import { selectIndicatorsForChart } from "./indicators/indicatorChartScope";
import { AlertLines } from "./AlertLines";
import { AlertOverlay } from "./AlertOverlay";
import { chartLayoutGeometry } from "./chartLayoutGeometry";
import { ChartArea } from "./ChartArea";
import { ReplayFloatingToolbar } from "@/components/replay/ReplayFloatingToolbar";
import { ReplaySelectionMirrorLayer } from "@/components/replay/ReplaySelectionMirrorLayer";
import { DrawingPreviewLayer } from "./DrawingPreviewLayer";
import { DrawingLayer } from "./DrawingLayer";
import { ChartPaneHud } from "./ChartPaneHud";
import { ChartTimeToolbar } from "./ChartTimeToolbar";
import { ChartPerformanceOverlay } from "./ChartPerformanceOverlay";
import { SmcLayer } from "@/components/smc/SmcLayer";
import { TradeLevels } from "@/components/trade/TradeLevels";
import { RiskPanel } from "@/components/trade/RiskPanel";
import { ReplaySelectionLayer } from "@/components/replay/ReplaySelectionLayer";
import { chartSettingsAtom } from "@/store/chartSettingsStore";
import { CHART_TRADE_BUTTONS_ENABLED } from "@/config/featureFlags";
import { marketQuoteAtom } from "@/store/marketDataStore";
import { setOrderPrefillAtom } from "@/store/tradeStore";
import { setDesktopWorkspaceAtom } from "@/store/uiStore";
import { PriceChart } from "./PriceChart";
import {
  persistPaneLiveSeries,
  restorePaneLiveSeries,
  selectPaneLiveSeries,
  type ChartSeriesSnapshot,
} from "./paneSeriesRetention";

// MT5 serves history through one bridge slot. Serializing read-only pane loads
// avoids filling the backend's request queue when a saved 2x2 layout restores
// several cold symbol/timeframe pairs at once. Active-chart history keeps its
// independent, higher-priority path.
let paneHistoryQueue: Promise<void> = Promise.resolve();

function isAbortError(error: unknown): boolean {
  if (!error) return false;
  if (error instanceof DOMException) return error.name === "AbortError";
  return (error as { name?: string }).name === "AbortError";
}

function abortError(): DOMException {
  return new DOMException("The pane history request was aborted", "AbortError");
}

function waitForPaneHistoryRetry(delayMs: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(abortError());
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function enqueuePaneHistory<T>(
  signal: AbortSignal,
  task: () => Promise<T>,
): Promise<T> {
  const run = async () => {
    if (signal.aborted) throw abortError();
    return task();
  };
  const result = paneHistoryQueue.then(run, run);
  paneHistoryQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

export function ChartLayoutWorkspace({
}: {
} = {}) {
  const preset = useAtomValue(chartLayoutPresetAtom);
  const [timeToolbarHost, setTimeToolbarHost] = useState<HTMLDivElement | null>(null);
  const panes = useAtomValue(chartPanesAtom);
  const activeSlot = useAtomValue(activeChartSlotAtom);
  const workspaceReady = useAtomValue(workspaceReadyAtom);
  const chartDropPreview = useAtomValue(chartSymbolDropPreviewAtom);
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const drawingLayoutId = useAtomValue(drawingLayoutIdAtom);
  const syncActivePane = useSetAtom(syncActiveChartPaneAtom);
  const activateChartPane = useSetAtom(activateChartPaneAtom);
  const setEditingDrawing = useSetAtom(setEditingDrawingAtom);
  const setEditingIndicator = useSetAtom(setEditingIndicatorAtom);
  const previousActiveSlot = useRef(activeSlot);
  const renderedSeriesByPane = useRef(new Map<string, ChartSeriesSnapshot>());
  const persistedSeriesMarkerByPane = useRef(new Map<string, string>());
  const [, refreshRetainedSeries] = useState(0);

  const slots = useMemo(() => visibleChartSlots(preset), [preset]);
  const activePane = panes.find((pane) => pane.slot === activeSlot) ?? panes[0];
  const activeReplay = useReplayClientProjection();
  const activeReplayOwnsPane = Boolean(
    activeReplay.snapshot?.tracks.some((track) => track.slot === activeSlot),
  );
  const toolbarSymbol = activePane?.initialized && activePane.symbol ? activePane.symbol : symbol;
  const toolbarTimeframe = activePane?.initialized ? activePane.timeframe : timeframe;
  const toolbarCandles = useCandles(toolbarSymbol, toolbarTimeframe) as Candle[];

  useEffect(() => {
    const switchedPane = previousActiveSlot.current !== activeSlot;
    const store = getDefaultStore();
    if (!isCurrentPaneProjection(
      { slot: activeSlot, symbol, timeframe },
      {
        slot: store.get(activeChartSlotAtom),
        symbol: store.get(symbolAtom),
        timeframe: store.get(timeframeAtom),
      },
    )) return;
    previousActiveSlot.current = activeSlot;
    if (switchedPane && activePane?.initialized) {
      setEditingDrawing(null);
      setEditingIndicator(null);
      return;
    }
    syncActivePane({ symbol, timeframe });
  }, [
    activePane?.id,
    activePane?.initialized,
    activePane?.symbol,
    activePane?.timeframe,
    activeSlot,
    setEditingDrawing,
    setEditingIndicator,
    symbol,
    syncActivePane,
    timeframe,
  ]);

  const activatePane = useCallback((pane: ChartPaneState) => {
    if (pane.slot === activeSlot) return;
    // A drawing/indicator gesture belongs to the pane where it started. Close
    // pane-local editors before changing the active store projection, but keep
    // the selected drawing tool so the user's first selection is not discarded
    // when they activate the pane they intend to draw on.
    setEditingDrawing(null);
    setEditingIndicator(null);
    activateChartPane(pane.slot);
  }, [
    activeSlot,
    activateChartPane,
    setEditingDrawing,
    setEditingIndicator,
  ]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let restored = false;
    const marketData = getMarketDataState();
    for (const pane of panes) {
      if (!pane.initialized || !pane.symbol) continue;
      if (marketData.getCandles(pane.symbol, pane.timeframe).length > 0) {
        continue;
      }
      const current = renderedSeriesByPane.current.get(pane.id);
      if (
        current?.source === "live" &&
        current.symbol === pane.symbol &&
        current.timeframe === pane.timeframe &&
        current.candles.length > 0
      ) {
        continue;
      }
      const cached = restorePaneLiveSeries(
        window.sessionStorage,
        drawingLayoutId,
        pane,
      );
      if (!cached) continue;
      renderedSeriesByPane.current.set(pane.id, cached);
      restored = true;
    }
    if (restored) refreshRetainedSeries((revision) => revision + 1);
  }, [drawingLayoutId, panes]);

  const rememberRenderedSeries = useCallback(
    (pane: ChartPaneState, snapshot: ChartSeriesSnapshot) => {
      // Replay bars are authoritative only for their owning session. Retaining
      // them as a live fallback would leak historical data into a pane after
      // Replay exits or changes scope.
      if (snapshot.source !== "live") return;
      renderedSeriesByPane.current.set(pane.id, snapshot);
      const last = snapshot.candles.at(-1);
      const marker = [
        snapshot.symbol,
        snapshot.timeframe,
        snapshot.candles.length,
        last?.time ?? "",
      ].join(":");
      const markerKey = `${pane.id}:${snapshot.symbol}:${snapshot.timeframe}`;
      if (
        typeof window !== "undefined" &&
        persistedSeriesMarkerByPane.current.get(markerKey) !== marker
      ) {
        persistedSeriesMarkerByPane.current.set(markerKey, marker);
        persistPaneLiveSeries(
          window.sessionStorage,
          drawingLayoutId,
          pane,
          snapshot,
        );
      }
    },
    [drawingLayoutId],
  );

  const geometry = chartLayoutGeometry(preset);
  return (
    <div className="flex h-full min-h-0 w-full flex-col">
    <ActivePaneMarketData enabled={
      workspaceReady &&
      !activeReplayOwnsPane &&
      toolbarCandles.length >= initialHistoryBars(toolbarTimeframe)
    } />
    <div
      style={{ gridTemplateAreas: geometry.gridTemplateAreas, gridTemplateColumns: `repeat(${geometry.columns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${geometry.rows}, minmax(0, 1fr))` }}
      data-chart-layout={preset}
      className={cn(
        "grid flex-1 min-h-0 w-full min-w-0 gap-px overflow-hidden bg-terminal-border",
        preset === "single" && "grid-cols-1 grid-rows-1",
        preset === "two_horizontal" && "grid-cols-2 grid-rows-1",
        preset === "two_vertical" && "grid-cols-1 grid-rows-2",
        preset === "grid_2x2" && "grid-cols-2 grid-rows-2",
      )}
    >
      {slots.map((slot) => {
        const pane = panes.find((candidate) => candidate.slot === slot) ?? panes[0]!;
        const active = slot === activeSlot;
        return (
          <section
            key={pane.id}
            style={{ gridArea: `p${slot}` }}
            data-chart-slot={slot}
            data-active-chart={active || undefined}
            aria-label={`Chart ${slot + 1}${active ? ", active" : ""}`}
            className={cn(
              "relative min-h-0 min-w-0 overflow-hidden bg-(--chart-bg)",
              active && preset !== "single" && "z-1 ring-1 ring-inset ring-brand",
              chartDropPreview?.slot === slot &&
                "z-2 ring-2 ring-inset ring-brand",
            )}
          >
            <ChartPaneRuntime
              key={pane.id}
              active={active}
              pane={pane}
              drawingLayoutId={drawingLayoutId}
              timeToolbarHost={preset === "single" ? undefined : timeToolbarHost}
              retainedSeries={renderedSeriesByPane.current.get(pane.id)}
              onSeriesSnapshot={(snapshot) => rememberRenderedSeries(pane, snapshot)}
              onActivate={() => activatePane(pane)}
            />
            {chartDropPreview?.slot === slot && (
              <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-brand/10 backdrop-blur-[1px]">
                <div className="rounded-lg border border-brand/60 bg-terminal-raised/95 px-3 py-2 text-xs font-semibold text-ink shadow-terminal">
                  Drop {chartDropPreview.symbol} on Chart {slot + 1}
                </div>
              </div>
            )}
          </section>
        );
      })}
    </div>
    <ReplayFloatingToolbar candles={toolbarCandles} />
    {preset !== "single" && <div data-layout-time-toolbar ref={setTimeToolbarHost} className="shrink-0" />}
    </div>
  );
}

function ChartPaneRuntime({
  active,
  pane,
  drawingLayoutId,
  retainedSeries,
  onSeriesSnapshot,
  onActivate,
  timeToolbarHost,
}: {
  active: boolean;
  pane: ChartPaneState;
  drawingLayoutId: string;
  retainedSeries?: ChartSeriesSnapshot;
  onSeriesSnapshot: (snapshot: ChartSeriesSnapshot) => void;
  onActivate: () => void;
  timeToolbarHost?: HTMLElement | null;
}) {
  const replayMode = useAtomValue(replayLayoutModeAtom);
  const replaySelectionMode = useAtomValue(replaySelectionModeAtom);
  const replay = useReplayClientProjection();
  const replayOwnsPane = Boolean(
    replay.snapshot?.tracks.some((track) => track.slot === pane.slot),
  );
  const indicatorRegistry = useAtomValue(indicatorsAtom);
  const activeDrawingRevision = useAtomValue(drawingsAtom);
  const timeZone = useAtomValue(resolvedChartTimeZoneAtom);
  const language = useAtomValue(appLanguageAtom);
  const indicators = useMemo(
    () =>
      selectIndicatorsForChart(indicatorRegistry, {
        layoutId: drawingLayoutId,
        chartId: pane.id,
      }),
    [drawingLayoutId, indicatorRegistry, pane.id],
  );
  const drawings = useMemo(() => {
    // Active drawing mutations are persisted synchronously. Subscribing to the
    // active slice invalidates this read-only projection for sibling panes.
    void activeDrawingRevision;
    return getCachedDrawingsForContext({
      symbol: pane.symbol,
      layoutId: drawingLayoutId,
      chartId: pane.id,
    });
  }, [activeDrawingRevision, drawingLayoutId, pane.id, pane.symbol]);
  const { candles, loading, recoveryError, retryRecovery, loadOlderCandles, loadCandlesAroundTime } = usePaneMarketData(
    pane,
    !replayOwnsPane,
    !replayOwnsPane,
  );
  const displayedCandles = useChartSeries(
    pane.slot,
    selectPaneLiveSeries(pane, candles, retainedSeries),
  );
  const last = displayedCandles[displayedCandles.length - 1];
  useSymbolTickSize(pane.symbol);
  const market = useMarketSymbol(pane.symbol);
  const quote = useAtomValue(marketQuoteAtom(pane.symbol));
  const settings = useAtomValue(chartSettingsAtom);
  const crosshair = useAtomValue(crosshairAtom);
  const activeLoading = useAtomValue(loadingAtom);
  const setOrderPrefill = useSetAtom(setOrderPrefillAtom);
  const setDesktopWorkspace = useSetAtom(setDesktopWorkspaceAtom);
  const setActiveCandles = useSetAtom(setCandlesAtom);
  const [mainChart, setMainChart] = useState<IChartApi | null>(null);
  const [chartTimeZone, setChartTimeZone] = useState<string | undefined>();
  const latestActivate = useRef(onActivate);
  latestActivate.current = onActivate;
  const hoverIntentRef = useRef<PaneHoverIntent | null>(null);
  if (!hoverIntentRef.current) {
    hoverIntentRef.current = createPaneHoverIntent(() => latestActivate.current());
  }
  const hoverIntent = hoverIntentRef.current;

  useEffect(() => {
    if (active) hoverIntent.cancel();
    return () => hoverIntent.cancel();
  }, [active, hoverIntent]);

  useEffect(() => {
    if (replayOwnsPane || candles.length === 0) return;
    onSeriesSnapshot({
      symbol: pane.symbol,
      timeframe: pane.timeframe,
      candles,
      source: "live",
    });
  }, [
    candles,
    onSeriesSnapshot,
    pane.symbol,
    pane.timeframe,
    replayOwnsPane,
  ]);

  useEffect(() => {
    if (!active || replayOwnsPane) return;
    setActiveCandles(candles);
  }, [active, candles, replayOwnsPane, setActiveCandles]);

  return (
    <div
      data-chart-pane-runtime
      data-chart-id={pane.id}
      onPointerEnter={(event) => {
        if (
          active ||
          (event.pointerType !== "mouse" && event.pointerType !== "pen")
        ) {
          hoverIntent.cancel();
          return;
        }
        if (event.buttons !== 0) {
          hoverIntent.cancel();
          return;
        }
        const target = event.target;
        if (
          target instanceof Element &&
          target.closest("button, a, input, select, textarea, [role='button'], [role='menuitem']")
        ) {
          hoverIntent.cancel();
          return;
        }
        hoverIntent.schedule(pane.slot, {
          immediate: replaySelectionMode !== "idle",
        });
      }}
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
        if (event.buttons !== 0) {
          hoverIntent.cancel();
          return;
        }
        const target = event.target;
        if (
          target instanceof Element &&
          target.closest("button, a, input, select, textarea, [role='button'], [role='menuitem']")
        ) {
          hoverIntent.cancel();
          return;
        }
        if (!active) {
          hoverIntent.schedule(pane.slot, {
            immediate: replaySelectionMode !== "idle",
          });
        }
      }}
      onPointerLeave={() => hoverIntent.cancel()}
      onPointerDownCapture={() => {
        hoverIntent.cancel();
        if (!active) hoverIntent.activateImmediately(pane.slot);
      }}
      className={cn(
        "chart-workspace relative isolate flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-(--chart-bg)",
        active && "z-10",
      )}
    >
      <ChartPerformanceOverlay />
      <ChartPaneHud
        symbol={pane.symbol}
        exchange={market?.exchange ?? ""}
        provider={market?.provider}
        providerSymbol={market?.providerSymbol}
        timeframe={pane.timeframe}
        precision={market?.pricePrecision ?? 2}
        last={active && crosshair?.time != null
          ? displayedCandles.find((candle) => candle.time === crosshair.time) ?? last
          : last}
        quote={quote}
        buySellButtonsVisible={CHART_TRADE_BUTTONS_ENABLED && settings.status.buySellButtonsVisible && settings.trading.buySellButtonsVisible}
        onTrade={(side, price) => {
          if (!active) onActivate();
          setOrderPrefill({ source: "context-menu", side, type: "market", price });
          setDesktopWorkspace("trade");
        }}
      />
      {(loading || (active && activeLoading)) && displayedCandles.length === 0 && (
        <div data-testid="chart-loading-overlay" className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-terminal-bg/55 backdrop-blur-[2px]">
          <div className="flex items-center gap-2 rounded-xl border border-terminal-border bg-terminal-raised px-4 py-3 text-xs font-semibold text-ink-muted shadow-terminal"><Loader2 className="animate-spin text-brand" size={18} /> Loading market data</div>
        </div>
      )}
      {recoveryError && displayedCandles.length <= 1 && (
        <div data-chart-history-error role="alert" className="absolute left-1/2 top-1/2 z-40 flex w-[min(26rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-2 rounded-xl border border-terminal-border bg-terminal-panel px-4 py-3 text-center text-xs shadow-terminal">
          <strong className="text-ink">{translate(language, "chart.history.loadFailure")}</strong>
          <span className="break-words text-ink-muted">{recoveryError}</span>
          <button type="button" onClick={(event) => { event.stopPropagation(); retryRecovery(); }} className="mx-auto rounded-lg border border-terminal-border bg-terminal-raised px-3 py-1.5 font-semibold text-ink hover:border-brand/60 hover:text-brand">{translate(language, "chart.history.retry")}</button>
        </div>
      )}
      <div data-chart-popup-bounds className="relative min-h-0 flex-1">
      <PriceChart
        candles={displayedCandles}
        indicatorsOverride={indicators}
        symbolOverride={pane.symbol}
        timeframeOverride={pane.timeframe}
        timeZone={chartTimeZone ?? timeZone}
        replayTrackSlot={pane.slot}
        interactive={active}
        localGestures
        registerAsMain={active}
        onReady={setMainChart}
        onLoadMoreHistory={replayOwnsPane ? undefined : loadOlderCandles}
        decorationsVisible
      >
        {active ? <>
          <SmcLayer />
          <TradeLevels />
          <DrawingLayer />
          <ReplaySelectionLayer candidates={displayedCandles} />
        </> : <>
          {replayMode === "all_charts" && (
          <ReplaySelectionMirrorLayer candidates={displayedCandles} />
          )}
          <DrawingPreviewLayer drawings={drawings} symbol={pane.symbol} timeframe={pane.timeframe} chartStyle={settings.symbol.style} />
        </>}
        <AlertLines chartId={pane.id} symbol={pane.symbol} />
        <AlertOverlay
          chartId={pane.id}
          symbol={pane.symbol}
          interactive={active}
        />
      </PriceChart>
      {active && <RiskPanel />}
      </div>
      {active && (timeToolbarHost === undefined
        ? <ChartTimeToolbar chart={mainChart} candles={displayedCandles} onLoadCandlesAroundTime={replayOwnsPane ? undefined : loadCandlesAroundTime} onTimeZoneChange={setChartTimeZone} />
        : timeToolbarHost
          ? createPortal(<ChartTimeToolbar chart={mainChart} candles={displayedCandles} onLoadCandlesAroundTime={replayOwnsPane ? undefined : loadCandlesAroundTime} onTimeZoneChange={setChartTimeZone} />, timeToolbarHost)
          : null)}
    </div>
  );
}

/** Keep the active chart's refresh, gap repair, and global history readiness behavior. */
function ActivePaneMarketData({ enabled }: { enabled: boolean }) {
  useMarketData({ enabled });
  return null;
}

function usePaneMarketData(
  pane: ChartPaneState,
  enabled: boolean,
  recoverHistory: boolean,
): {
  candles: Candle[];
  loading: boolean;
  recoveryError: string | null;
  retryRecovery: () => void;
  loadOlderCandles: () => Promise<LoadMoreHistoryResult>;
  loadCandlesAroundTime: (time: number) => Promise<{ candles: Candle[]; requestedTime: number; resolvedTime: number }>;
} {
  const candles = useCandles(pane.symbol, pane.timeframe) as Candle[];
  // The MT5 catalog is populated asynchronously. Subscribe to its size so a
  // preview that mounted during the cold-start window retries once symbols are
  // available instead of remaining blank until the pane is activated.
  const catalogSize = useAtomValue(marketSymbolsAtom).length;
  const workspaceReady = useAtomValue(workspaceReadyAtom);
  const [loading, setLoading] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const olderRequestInFlight = useRef(false);
  const provider = pane.symbol ? getMarketSymbol(pane.symbol)?.provider : undefined;
  const retryRecovery = useCallback(() => setRetryToken((current) => current + 1), []);

  const loadOlderCandles = useCallback(async (): Promise<LoadMoreHistoryResult> => {
    const first = getMarketDataState().getCandles(pane.symbol, pane.timeframe)[0];
    if (!enabled || !pane.symbol || !first || olderRequestInFlight.current) {
      return { status: "retry" };
    }
    olderRequestInFlight.current = true;
    try {
      const page = await getHistoricalDataService().loadHistoryPage({
        symbol: pane.symbol,
        timeframe: pane.timeframe,
        limit: historyPageBars(pane.timeframe),
        before: first.time,
      });
      if (pane.slot !== getDefaultStore().get(activeChartSlotAtom)) return { status: "retry" };
      if (provider === "mt5" && !canPublishMt5HistoryPage(page)) return { status: "retry" };
      if (page.candles.length === 0 || page.candles[0]!.time >= first.time) {
        return page.hasMore === false ? { status: "exhausted" } : { status: "retry" };
      }
      getMarketDataState().setCandles(pane.symbol, pane.timeframe, page.candles);
      return { status: "loaded" };
    } catch {
      return { status: "retry" };
    } finally {
      olderRequestInFlight.current = false;
    }
  }, [enabled, pane.slot, pane.symbol, pane.timeframe, provider]);

  const loadCandlesAroundTime = useCallback(async (time: number) => {
    if (!enabled || pane.slot !== getDefaultStore().get(activeChartSlotAtom)) {
      throw new Error("Chart history is not ready yet");
    }
    if (!pane.symbol || !Number.isFinite(time) || time <= 0) {
      throw new Error("A valid symbol and date are required");
    }
    const result = await getHistoricalDataService().loadHistoryAround({
      symbol: pane.symbol,
      timeframe: pane.timeframe,
      time,
      limit: historyPageBars(pane.timeframe),
    });
    const marketData = getMarketDataState();
    marketData.setCandles(pane.symbol, pane.timeframe, result.candles);
    const merged = marketData.getCandles(pane.symbol, pane.timeframe) as Candle[];
    if (!merged.some((candle) => candle.time === result.resolvedTime)) {
      throw new Error("The selected candle could not be retained in the chart history window");
    }
    return { candles: merged, requestedTime: result.requestedTime, resolvedTime: result.resolvedTime };
  }, [enabled, pane.slot, pane.symbol, pane.timeframe]);

  useEffect(() => {
    if (!enabled) return;
    const market = pane.symbol ? getMarketSymbol(pane.symbol) : undefined;
    if (
      !workspaceReady ||
      !pane.initialized ||
      !pane.symbol ||
      !market
    ) return;
    const marketData = getMarketDataState();
    getMarketDataService();
    marketData.subscribe({
      symbol: pane.symbol,
      channels: ["kline"],
      timeframe: pane.timeframe,
    });

    return () => {
      marketData.unsubscribe(pane.symbol, pane.timeframe);
    };
  }, [
    catalogSize,
    enabled,
    pane.initialized,
    pane.symbol,
    pane.timeframe,
    workspaceReady,
  ]);

  useEffect(() => {
    if (!enabled || !recoverHistory) {
      setLoading(false);
      setRecoveryError(null);
      return;
    }
    const market = pane.symbol ? getMarketSymbol(pane.symbol) : undefined;
    if (
      !workspaceReady ||
      !pane.initialized ||
      !pane.symbol ||
      !market
    ) {
      setLoading(false);
      setRecoveryError(null);
      return;
    }
    const marketData = getMarketDataState();
    const controller = new AbortController();
    const historyLimit = initialHistoryBars(pane.timeframe);

    // A realtime subscription may win the race with this effect. A few live
    // bars are useful for painting, but do not establish an initial window.
    if (marketData.getCandles(pane.symbol, pane.timeframe).length < historyLimit) {
      setLoading(true);
      setRecoveryError(null);
      void (async () => {
        let retryAttempt = 0;
        let loggedFailure = false;

        while (!controller.signal.aborted) {
          try {
            const loadHistory = async () => {
              const cached = marketData.getCandles(pane.symbol, pane.timeframe) as Candle[];
              if (cached.length >= historyLimit) return cached;
              const page = await getHistoricalDataService().loadHistoryPage(
                {
                  symbol: pane.symbol,
                  timeframe: pane.timeframe,
                  limit: historyLimit,
                },
                { signal: controller.signal },
              );
              if (market.provider === "mt5" && !canPublishMt5HistoryPage(page)) {
                throw new Error(
                  mt5HistoryFreshnessError(page, pane.symbol, pane.timeframe),
                );
              }
              return page.candles;
            };
            const history =
              market.provider === "mt5"
                ? await enqueuePaneHistory(controller.signal, loadHistory)
                : await loadHistory();
            if (controller.signal.aborted) return;
            if (history.length === 0) {
              throw new Error(`No history candles returned for ${pane.symbol} ${pane.timeframe}`);
            }
            marketData.setCandles(pane.symbol, pane.timeframe, history);
            return;
          } catch (error) {
            if (controller.signal.aborted || isAbortError(error)) return;
            const message = error instanceof Error ? error.message : String(error);
            if (!loggedFailure) {
              loggedFailure = true;
              getDefaultStore().set(
                logAtom,
                "warn",
                `Pane history load failed for ${pane.symbol} ${pane.timeframe}; retrying: ${message}`,
              );
            }
            retryAttempt += 1;
            const retryDelay = paneHistoryRetryDelayMs(retryAttempt, pane.slot);
            if (retryDelay === null) {
              setRecoveryError(message);
              getDefaultStore().set(
                logAtom,
                "warn",
                `Pane history recovery stopped after ${retryAttempt} attempts for ${pane.symbol} ${pane.timeframe}: ${message}`,
              );
              return;
            }
            // Pane-specific jitter prevents several cold panes from retrying in
            // lockstep after the backend bridge reconnects.
            await waitForPaneHistoryRetry(retryDelay, controller.signal);
          }
        }
      })()
        .catch((error) => {
          if (!controller.signal.aborted && !isAbortError(error)) {
            const message = error instanceof Error ? error.message : String(error);
            getDefaultStore().set(
              logAtom,
              "warn",
              `Pane history recovery stopped for ${pane.symbol} ${pane.timeframe}: ${message}`,
            );
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    } else {
      setLoading(false);
      setRecoveryError(null);
    }

    return () => {
      controller.abort();
    };
  }, [
    catalogSize,
    enabled,
    pane.initialized,
    pane.slot,
    pane.symbol,
    pane.timeframe,
    recoverHistory,
    retryToken,
    workspaceReady,
  ]);

  return {
    candles: workspaceReady ? candles : [],
    loading: workspaceReady && loading,
    recoveryError,
    retryRecovery,
    loadOlderCandles,
    loadCandlesAroundTime,
  };
}
