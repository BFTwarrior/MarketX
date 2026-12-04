"use client";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { IChartApi } from "lightweight-charts";
import type { ReactNode } from "react";
import { useMarketData } from "@/hooks/useMarketData";
import { useChartSeries } from "@/hooks/useChartSeries";
import { useCandles } from "@/hooks/useCandles";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { useAtomValue, useSetAtom } from "jotai";
import { workspaceReadyAtom } from "@/store/authStore";
import {
  symbolAtom,
  timeframeAtom,
  loadingAtom,
  activeIndicatorsAtom,
  crosshairAtom,
} from "@/store/chartStore";
import { marketQuoteAtom } from "@/store/marketDataStore";
import { setOrderPrefillAtom } from "@/store/tradeStore";
import { setDesktopWorkspaceAtom } from "@/store/uiStore";
import { chartSettingsAtom } from "@/store/chartSettingsStore";
import { CHART_TRADE_BUTTONS_ENABLED } from "@/config/featureFlags";
import { useMarketSymbol } from "@/store/marketSymbolStore";
import { useSymbolTickSize } from "@/hooks/useSymbolTickSize";
import { appLanguageAtom } from "@/store/localeStore";
import { translate } from "@/i18n/localization";
import { PriceChart } from "./PriceChart";
import { ChartPaneHud } from "./ChartPaneHud";
import { ChartTimeToolbar } from "./ChartTimeToolbar";
import { DrawingLayer } from "./DrawingLayer";
import { AlertOverlay } from "./AlertOverlay";
import { AlertLines } from "./AlertLines";
import { ReplaySelectionLayer } from "@/components/replay/ReplaySelectionLayer";
import { ReplayFloatingToolbar } from "@/components/replay/ReplayFloatingToolbar";
import { SmcLayer } from "@/components/smc/SmcLayer";
import { TradeLevels } from "@/components/trade/TradeLevels";
import { RiskPanel } from "@/components/trade/RiskPanel";
import { Loader2 } from "lucide-react";
import { ChartPerformanceOverlay } from "./ChartPerformanceOverlay";
import { shouldShowChartLoading } from "./chartLoadingPolicy";
import {
  createChartBenchmarkCandles,
  createPhase2BenchmarkIndicators,
  isChartBenchmarkSize,
  setActiveChartBenchmarkCandles,
} from "@/services/chartBenchmarkFixtures";
import { loadIndicatorCatalog } from "@/services/indicatorDefinitions";
import type { Candle, IndicatorConfig } from "@/types";
import {
  selectPaneLiveSeries,
  type ChartSeriesSnapshot,
} from "./paneSeriesRetention";

const EMPTY_CANDLES: Candle[] = [];

/** Center chart region: price chart, SMC + drawing overlays, indicator panes. */
export function ChartArea({
  slot = 0,
  chartId = "main",
  retainedLiveSeries,
  onSeriesSnapshot,
  timeToolbarHost,
}: {
  timeToolbarHost?: HTMLElement | null;
  slot?: number;
  chartId?: string;
  retainedLiveSeries?: ChartSeriesSnapshot;
  onSeriesSnapshot?: (snapshot: ChartSeriesSnapshot) => void;
} = {}) {
  const replay = useReplayClientProjection();
  const workspaceReady = useAtomValue(workspaceReadyAtom);
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const replayOwnsChart = Boolean(
    replay.snapshot?.tracks.some((track) => track.slot === slot),
  );
  const { loadOlderCandles, loadCandlesAroundTime, historyLoadError, retryHistory } = useMarketData({
    enabled: workspaceReady && !replayOwnsChart,
  });
  const keyedLiveCandles = useCandles(symbol, timeframe) as Candle[];
  const liveCandles = selectPaneLiveSeries(
    { symbol, timeframe },
    keyedLiveCandles,
    retainedLiveSeries,
  );
  const candles = useChartSeries(
    slot,
    workspaceReady ? liveCandles : EMPTY_CANDLES,
  );
  const loading = useAtomValue(loadingAtom);
  const language = useAtomValue(appLanguageAtom);
  const indicators = useAtomValue(activeIndicatorsAtom);
  const quote = useAtomValue(marketQuoteAtom(symbol));
  const crosshair = useAtomValue(crosshairAtom);
  const chartSettings = useAtomValue(chartSettingsAtom);
  const setOrderPrefill = useSetAtom(setOrderPrefillAtom);
  const setDesktopWorkspace = useSetAtom(setDesktopWorkspaceAtom);
  const [mainChart, setMainChart] = useState<IChartApi | null>(null);
  const [chartTimeZone, setChartTimeZone] = useState<string | undefined>();
  const [benchmarkCandles, setBenchmarkCandles] = useState<Candle[] | null>(null);
  const [benchmarkStartIndex, setBenchmarkStartIndex] = useState(0);
  const [benchmarkVisibleCount, setBenchmarkVisibleCount] = useState<number | null>(null);
  const [benchmarkProfile, setBenchmarkProfile] = useState<
    "workspace" | "phase2" | "phase3"
  >("workspace");
  const [benchmarkIndicators, setBenchmarkIndicators] = useState<IndicatorConfig[]>([]);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const params = new URLSearchParams(window.location.search);
    const requested = Number(params.get("chartFixture"));
    if (!isChartBenchmarkSize(requested)) return;
    const requestedProfile = params.get("chartBenchmarkProfile");
    setBenchmarkProfile(
      requestedProfile === "phase2" || requestedProfile === "phase3"
        ? requestedProfile
        : "workspace",
    );
    const fixture = createChartBenchmarkCandles(requested);
    const requestedTail = Number(params.get("chartFixtureTail"));
    const initialStart = Number.isFinite(requestedTail) && requestedTail > 0
      ? Math.max(0, fixture.length - Math.floor(requestedTail))
      : 0;
    setBenchmarkStartIndex(initialStart);
    setActiveChartBenchmarkCandles(fixture.slice(initialStart));
    setBenchmarkCandles(fixture);
    setBenchmarkVisibleCount(fixture.length);
    const handleReplay = (event: Event) => {
      const detail = (event as CustomEvent<{
        count?: number;
        allowEmpty?: boolean;
      }>).detail;
      const count = detail?.count;
      if (Number.isFinite(count)) {
        const minimumCount = detail?.allowEmpty ? initialStart : initialStart + 1;
        const nextCount = Math.max(minimumCount, Math.min(fixture.length, Number(count)));
        setBenchmarkVisibleCount(nextCount);
        setActiveChartBenchmarkCandles(fixture.slice(initialStart, nextCount));
      }
    };
    const handlePrepend = (event: Event) => {
      const count = Number(
        (event as CustomEvent<{ count?: number }>).detail?.count ?? 0,
      );
      if (!Number.isFinite(count) || count <= 0) return;
      setBenchmarkStartIndex((current) => {
        const next = Math.max(0, current - Math.floor(count));
        setActiveChartBenchmarkCandles(fixture.slice(next));
        return next;
      });
    };
    window.addEventListener("chart-benchmark-replay", handleReplay);
    window.addEventListener("chart-benchmark-prepend", handlePrepend);
    return () => {
      window.removeEventListener("chart-benchmark-replay", handleReplay);
      window.removeEventListener("chart-benchmark-prepend", handlePrepend);
      setActiveChartBenchmarkCandles(null);
    };
  }, []);

  useEffect(() => {
    if (benchmarkProfile !== "phase2") {
      setBenchmarkIndicators([]);
      return;
    }
    let cancelled = false;
    loadIndicatorCatalog()
      .then((definitions) => {
        if (!cancelled) {
          setBenchmarkIndicators(createPhase2BenchmarkIndicators(definitions));
        }
      })
      .catch(() => {
        if (!cancelled) setBenchmarkIndicators([]);
      });
    return () => {
      cancelled = true;
    };
  }, [benchmarkProfile]);

  const displayedCandles = useMemo(
    () => benchmarkCandles
      ? benchmarkCandles.slice(
          benchmarkStartIndex,
          benchmarkVisibleCount ?? benchmarkCandles.length,
        )
      : candles,
    [benchmarkCandles, benchmarkStartIndex, benchmarkVisibleCount, candles],
  );

  useEffect(() => {
    if (
      benchmarkCandles ||
      !onSeriesSnapshot ||
      !symbol ||
      displayedCandles.length === 0
    ) {
      return;
    }
    onSeriesSnapshot({
      symbol,
      timeframe,
      candles: displayedCandles,
      source: replayOwnsChart ? "replay" : "live",
    });
  }, [
    benchmarkCandles,
    displayedCandles,
    onSeriesSnapshot,
    replayOwnsChart,
    symbol,
    timeframe,
  ]);

  useSymbolTickSize(symbol);
  const meta = useMarketSymbol(symbol);
  const precision = meta?.pricePrecision ?? 2;
  const exchange = meta?.exchange ?? "";
  const displayedIndicators = useMemo(
    () => benchmarkProfile === "phase2"
      ? benchmarkIndicators
      : benchmarkProfile === "phase3"
        ? []
        : indicators,
    [benchmarkIndicators, benchmarkProfile, indicators],
  );
  const showLoading = shouldShowChartLoading({
    benchmark: Boolean(benchmarkCandles),
    replayOwnsChart,
    replayConnecting: replay.connection === "connecting",
    loading,
    candleCount: displayedCandles.length,
  });

  const last = displayedCandles[displayedCandles.length - 1];
  const handleHudTrade = (side: "long" | "short", price: number) => {
    setOrderPrefill({ source: "context-menu", side, type: "market", price });
    setDesktopWorkspace("trade");
  };
  const historyReadiness = historyLoadError
    ? "error"
    : showLoading
      ? "loading"
      : displayedCandles.length > 0
        ? "ready"
        : workspaceReady
          ? "empty"
          : "pending";
  const browserTestAttributes = process.env.NODE_ENV === "production"
    ? {}
    : {
        "data-chart-id": chartId,
        "data-chart-state": workspaceReady && mainChart ? "ready" : "pending",
        "data-chart-history-state": historyReadiness,
        "data-chart-history-error": historyLoadError ?? undefined,
      };

  const timeToolbar = <ChartTimeToolbar chart={mainChart} candles={displayedCandles}
    onLoadCandlesAroundTime={benchmarkCandles || replayOwnsChart ? undefined : loadCandlesAroundTime}
    onTimeZoneChange={setChartTimeZone} />;
  return (
    <div {...browserTestAttributes} className="chart-workspace relative isolate flex h-full min-w-0 w-full flex-col overflow-hidden bg-(--chart-bg)">
      <ChartPerformanceOverlay />
      {/* Chart header: symbol 路 exchange 路 TF + OHLC row */}
      <ChartPaneHud
        symbol={symbol}
        exchange={exchange}
        provider={meta?.provider}
        providerSymbol={meta?.providerSymbol}
        timeframe={timeframe}
        precision={precision}
        last={displayedCandles.find(candle => candle.time === crosshair?.time) ?? last}
        quote={quote}
        buySellButtonsVisible={CHART_TRADE_BUTTONS_ENABLED && chartSettings.status.buySellButtonsVisible && chartSettings.trading.buySellButtonsVisible}
        onTrade={handleHudTrade}
      />

      {/* Current-price marker is rendered inside PriceChart so it can track the price scale. */}

      {showLoading && (
        <div data-testid="chart-loading-overlay" className="absolute inset-0 z-20 flex items-center justify-center bg-terminal-bg/55 backdrop-blur-[2px]">
          <div className="flex items-center gap-2 rounded-xl border border-terminal-border bg-terminal-raised px-4 py-3 text-xs font-semibold text-ink-muted shadow-terminal"><Loader2 className="animate-spin text-brand" size={18} /> Loading market data</div>
        </div>
      )}
      {historyLoadError && displayedCandles.length <= 1 && !showLoading && (
        <div
          data-chart-history-error
          role="alert"
          className="absolute left-1/2 top-1/2 z-20 flex w-[min(26rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-2 rounded-xl border border-terminal-border bg-terminal-panel px-4 py-3 text-center text-xs shadow-terminal"
        >
          <strong className="text-ink">
            {translate(language, "chart.history.loadFailure")}
          </strong>
          <span className="break-words text-ink-muted">{historyLoadError}</span>
          <button
            type="button"
            onClick={retryHistory}
            className="mx-auto rounded-lg border border-terminal-border bg-terminal-raised px-3 py-1.5 font-semibold text-ink hover:border-brand/60 hover:text-brand"
          >
            {translate(language, "chart.history.retry")}
          </button>
        </div>
      )}

      <div data-chart-popup-bounds className="relative min-h-0 flex-1">
        <PriceChart
          candles={displayedCandles}
          indicatorsOverride={displayedIndicators}
          onLoadMoreHistory={benchmarkCandles ? undefined : loadOlderCandles}
          onReady={setMainChart}
          timeZone={chartTimeZone}
          replayTrackSlot={slot}
        >
          <SmcLayer />
          <TradeLevels />
          <AlertLines chartId={chartId} symbol={symbol} />
          <AlertOverlay chartId={chartId} symbol={symbol} />
          <DrawingLayer />
          <ReplaySelectionLayer candidates={displayedCandles} />
        </PriceChart>
        <RiskPanel />
      </div>

      {timeToolbarHost === undefined ? timeToolbar : timeToolbarHost ? createPortal(timeToolbar, timeToolbarHost) : null}
    </div>
  );
}
