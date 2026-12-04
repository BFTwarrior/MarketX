"use client";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type IChartApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type {
  Candle,
  IndicatorConfig,
  IndicatorDashboard,
  LoadMoreHistoryResult,
  Timeframe,
} from "@/types";
import { useAtomValue, useSetAtom } from "jotai";
import { useI18n } from "@/hooks/useI18n";
import {
  symbolAtom,
  timeframeAtom,
  activeIndicatorsAtom,
  crosshairAtom,
  setCrosshairAtom,
  updateIndicatorAtom,
  removeIndicatorAtom,
  setEditingIndicatorAtom,
  loadPineScriptAtom,
  pineEditorScriptIdAtom,
  pineEditorSourceAtom,
  pineEditorTitleAtom,
  activeToolAtom,
} from "@/store/chartStore";
import { showRightPanelTabAtom, themeAtom, gridVisibleAtom } from "@/store/uiStore";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { useMarketSymbol } from "@/store/marketSymbolStore";
import { chartColors } from "./chartTheme";
import {
  timeScaleDefaults,
} from "./chartVisualProfile";
import { resolveCandleViewport, type CandleViewport } from "@/services/candleViewport";
import { candleIntervalSeconds, timeScaleWhitespacePoints } from "./timeScaleWhitespace";
import { getChartOptimizationDecision } from "@/services/chartOptimizationRollout";
import type {
  IndicatorRuntimeContext,
} from "@/services/indicatorRuntimePolicy";
import {
  replayCutoffFromVisibleThrough,
} from "@/services/indicatorRuntimePolicy";
import { resolveRealtimeSeriesUpdatePlan } from "@/services/market-data/candleSeries";
import { useCountdown } from "@/hooks/useCountdown";
import {
  marketQuoteAtom,
  marketSessionAtom,
} from "@/store/marketDataStore";
import { ChartContextObj, type ChartCtx } from "./ChartContext";
import { ChartContextMenu, type ContextMenuState } from "./ChartContextMenu";
import { ChartLockedTimeLine } from "./ChartLockedTimeLine";
import { hitChartCandle } from "./chartContextMenuModel";
import { ChartDataTable } from "./ChartDataTable";
import { ChartAxisContextMenu, type ChartAxisMenuState } from "./ChartAxisContextMenu";
import { ChartSettingsDialog } from "./settings/ChartSettingsDialog";
import { chartSettingsAtom, saveChartSettingsAtom } from "@/store/chartSettingsStore";
import { CHART_TRADE_BUTTONS_ENABLED } from "@/config/featureFlags";
import { appLanguageAtom } from "@/store/localeStore";
import { IndicatorLegend } from "./IndicatorLegend";
import {
  shouldInitializeReplayViewport,
  shouldRealignReplayViewport,
} from "./replayViewport";
import { decideAutoFitCandleWindow } from "./chartAutoFitPolicy";
import {
  interpolateReplayCandle,
  replayAppendedCandles,
  replayCandleAnimationDuration,
  replayCandleAnimationStart,
  replayCandlesEqual,
  shouldFreezeReplayCandleAnimation,
} from "./replayCandlePresentation";
import {
  incrementChartPerformanceCounter,
  isChartPerformanceProbeEnabled,
  measureChartPerformance,
  measureChartSeriesWrite,
} from "@/services/chartPerformanceProbe";
import { measureChartPaneMetrics } from "./chartPaneMetrics";
import { endPriceScalePan } from "./chartPriceScalePan";
import {
  paneLegendTopsEqual,
  resolvePaneLegendTops,
} from "./paneLegendLayout";
import {
  chartPriceScaleRawWidth,
  chartPriceScaleSide,
} from "./chartPriceScaleSide";
import { isCandleDataWindowReset } from "./chartDataWindowPolicy";
import {
  initializeReplaySessionViewport,
  keepLatestBarInView,
  logicalRangeAfterDataReplacement,
  readPriceScaleWidth,
  updateCandleLookup,
  type CurrentPriceMarkerState,
  type ProjectedIndicatorLabel,
} from "./priceChartModel";
import { IndicatorOverlay } from "./IndicatorOverlay";
import { CurrentPriceMarker } from "./CurrentPriceMarker";
import { useChartRuntimeRefs } from "./runtime/chartRuntimeRefs";
import { useChartInstance } from "./runtime/useChartInstance";
import { useChartPresentation } from "./runtime/useChartPresentation";
import { useChartHistoryPaging } from "./runtime/useChartHistoryPaging";
import { useChartPriceLines } from "./runtime/useChartPriceLines";
import { useChartIndicators } from "./runtime/useChartIndicators";
import { usePriceChartCandles } from "./runtime/usePriceChartCandles";
import { useChartChartStyle } from "./runtime/useChartChartStyle";
import { useChartSynchronization } from "./useChartSynchronization";
import { getMainChart, setMainChart, setMainChartDefaultViewport } from "./chartRegistry";
import { useComparisonSymbols } from "@/store/comparisonStore";
import { useChartComparisons } from "./runtime/useChartComparisons";
import { isChartValueTooltipCursor } from "./chartValueTooltipModel";
import { ChartValueTooltip } from "./ChartValueTooltip";
import { chartValueTooltipEnabledAtom } from "@/store/chartValueTooltipStore";

/**
 * Main candlestick chart. Plots the supplied (replay-aware) candles, overlays
 * non-pane indicators, reports the crosshair, and exposes an imperative
 * ChartContext so overlay layers (drawings, SMC) can convert price/time to
 * pixel coordinates and repaint in lock-step with pan/zoom.
 */
export function PriceChart({
  candles,
  indicatorsOverride,
  children,
  onLoadMoreHistory,
  onReady,
  timeZone,
  symbolOverride,
  timeframeOverride,
  replayTrackSlot = 0,
  interactive = true,
  localGestures,
  registerAsMain = true,
  decorationsVisible = true,
}: {
  candles: Candle[];
  indicatorsOverride?: IndicatorConfig[];
  children?: React.ReactNode;
  onLoadMoreHistory?: () => Promise<LoadMoreHistoryResult | void> | LoadMoreHistoryResult | void;
  onReady?: (chart: IChartApi | null) => void;
  timeZone?: string;
  symbolOverride?: string;
  timeframeOverride?: Timeframe;
  replayTrackSlot?: number;
  interactive?: boolean;
  localGestures?: boolean;
  registerAsMain?: boolean;
  decorationsVisible?: boolean;
}) {
  const { t: translate } = useI18n();
  const rt = useChartRuntimeRefs();
  const interactiveRef = useRef(interactive);
  interactiveRef.current = interactive;
  const containerRef = rt.container;
  const chartRef = rt.chart;
  const viewportControllerRef = rt.viewport;
  const candleSeriesRef = rt.candleSeries;
  const timeScaleWhitespaceSeriesRef = rt.timeScaleWhitespaceSeries;
  const timeScaleWhitespaceKeyRef = rt.timeScaleWhitespaceKey;
  const fittedRef = rt.fitted;
  const lastAutoFitLengthRef = rt.lastAutoFitLength;
  const pendingMarketViewportResetRef = rt.pendingMarketViewportReset;
  const initializedReplaySessionRef = rt.initializedReplaySession;
  const activeReplaySessionRef = rt.activeReplaySession;
  const activeMarketSeriesKeyRef = rt.activeMarketSeriesKey;
  const appliedMarketSeriesKeyRef = rt.appliedMarketSeriesKey;
  const prevCandlesRef = rt.prevCandles;
  const candleByTimeRef = rt.candleByTime;
  const prevThemeRef = rt.prevTheme;
  const bumpRafRef = rt.bumpRaf;
  const candleAnimationRafRef = rt.candleAnimationRaf;
  const autoFitRafRef = rt.autoFitRaf;
  const replayViewportInitRafRef = rt.replayViewportInitRaf;
  const historyPrependViewportRafRef = rt.historyPrependViewportRaf;
  const historyPrefetchTimerRef = rt.historyPrefetchTimer;
  const renderedLatestCandleRef = rt.renderedLatestCandle;
  const renderedCandleCountRef = rt.renderedCandleCount;
  const candlesRef = rt.candles;
  const loadMoreHistoryRef = rt.loadMoreHistory;
  const loadMoreInFlightRef = rt.loadMoreInFlight;
  const loadMoreGenerationRef = rt.loadMoreGeneration;
  const lastLoadMoreFirstTimeRef = rt.lastLoadMoreFirstTime;
  const indicatorViewportRef = rt.indicatorViewport;
  const visibleLogicalRangeRef = rt.visibleLogicalRange;
  const derivedDataEnabledRef = rt.derivedDataEnabled;
  const crosshairRafRef = rt.crosshairRaf;
  const pendingCrosshairRef = rt.pendingCrosshair;
  const indicatorRuntimeContextRef = rt.indicatorRuntimeContext;
  const activeDrawingTool = useAtomValue(activeToolAtom);
  const chartValueTooltipEnabled = useAtomValue(chartValueTooltipEnabledAtom);
  /**
   * Push the value-less time-scale points that keep the time axis, and with it
   * the vertical grid lines, painted across the right-offset whitespace —
   * TradingView's behaviour. Keyed on the candle tail (newest time + interval)
   * so a forming-bar tick, which rewrites nothing the projection depends on,
   * does not re-project on every update.
   */
  const writeTimeScaleWhitespace = useCallback((source: readonly Candle[]) => {
    const series = timeScaleWhitespaceSeriesRef.current;
    if (!series) return;
    const interval = candleIntervalSeconds(source);
    const key =
      source.length > 0 && interval !== null
        ? `${source[source.length - 1].time}:${interval}`
        : "none";
    if (timeScaleWhitespaceKeyRef.current === key) return;
    timeScaleWhitespaceKeyRef.current = key;
    series.setData(interval !== null ? timeScaleWhitespacePoints(source) : []);
  // Refs come from the chart runtime and therefore have stable identity.
  // They are deliberately left out of the dependency list: adding them is
  // noise and would bury real prop/state dependency mistakes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Refs come from the chart runtime and therefore have stable identity.
  // They are deliberately left out of the dependency list: adding them is
  // noise and would bury real prop/state dependency mistakes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const readRenderedCandle = useCallback(() => renderedLatestCandleRef.current, []);
  const [paneLegendLayout, setPaneLegendLayout] = useState<{
    signature: string;
    tops: Record<string, number>;
  }>({ signature: "", tops: {} });

  const theme = useAtomValue(themeAtom);
  const gridVisible = useAtomValue(gridVisibleAtom);
  const chartSettings = useAtomValue(chartSettingsAtom);
  // The buy/sell HUD row sits above the legend; when it is enabled the legend
  // starts below it so the row can never cover the legend's action buttons.
  const tradeButtonsVisible =
    CHART_TRADE_BUTTONS_ENABLED &&
    chartSettings.status.buySellButtonsVisible &&
    chartSettings.trading.buySellButtonsVisible;
  // Main-pane series (candles and overlay indicators) must live on the same
  // price scale as the visible axis, otherwise moving the axis leaves it empty.
  const mainPriceScaleSide = chartPriceScaleSide(chartSettings.scales.axisPosition);
  const appLanguage = useAtomValue(appLanguageAtom);
  const replayProjection = useReplayClientProjection();
  const replaySnapshot = replayProjection.snapshot;
  const replayTrack = replaySnapshot?.tracks.find(
    (track) => track.slot === replayTrackSlot,
  );
  const replaySessionId = replayTrack ? replaySnapshot?.id ?? null : null;
  activeReplaySessionRef.current = replaySessionId;
  const replayActive = Boolean(replayTrack);
  const replayPlaying = replayActive && replaySnapshot?.status === "playing";
  const replaySpeed = replaySnapshot?.speed ?? 1;
  const storedSymbol = useAtomValue(symbolAtom);
  const storedTimeframe = useAtomValue(timeframeAtom);
  const symbol = symbolOverride ?? storedSymbol;
  const timeframe = timeframeOverride ?? storedTimeframe;
  const marketSeriesKey = `${symbol}:${timeframe}`;
  activeMarketSeriesKeyRef.current = marketSeriesKey;
  const marketSymbol = useMarketSymbol(symbol);
  const indicatorRuntimeContext = useMemo<IndicatorRuntimeContext>(() => {
    const context: IndicatorRuntimeContext = {
      symbol,
      timeframe,
      symbolType: marketSymbol?.assetClass,
      mintick: marketSymbol?.tickSize,
      timezone: timeZone && timeZone !== "exchange" ? timeZone : undefined,
    };
    if (!replayActive || !replaySessionId) return context;
    const replayCutoff = replayCutoffFromVisibleThrough(
      replayTrack?.visibleThrough,
    );
    return replayCutoff == null
      ? { ...context, replaySessionId }
      : { ...context, replaySessionId, replayCutoff };
  }, [
    marketSymbol?.assetClass,
    marketSymbol?.tickSize,
    replayActive,
    replaySessionId,
    replayTrack?.visibleThrough,
    symbol,
    timeframe,
    timeZone,
  ]);
  indicatorRuntimeContextRef.current = indicatorRuntimeContext;
  const storedIndicators = useAtomValue(activeIndicatorsAtom);
  const comparisonSymbols = useComparisonSymbols();
  const indicators = indicatorsOverride ?? storedIndicators;
  const crosshair = useAtomValue(crosshairAtom);
  const setCrosshair = useSetAtom(setCrosshairAtom);
  const updateIndicator = useSetAtom(updateIndicatorAtom);
  const removeIndicator = useSetAtom(removeIndicatorAtom);
  const setEditingIndicator = useSetAtom(setEditingIndicatorAtom);
  const loadPineScript = useSetAtom(loadPineScriptAtom);
  const setPineEditorScriptId = useSetAtom(pineEditorScriptIdAtom);
  const setPineEditorTitle = useSetAtom(pineEditorTitleAtom);
  const setPineEditorSource = useSetAtom(pineEditorSourceAtom);
  const showRightPanelTab = useSetAtom(showRightPanelTabAtom);

  const [lockedTime, setLockedTime] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [version, setVersion] = useState(0);
  const [indicatorViewport, setIndicatorViewport] = useState<CandleViewport | null>(null);
  const [priceMarker, setPriceMarker] = useState<CurrentPriceMarkerState | null>(null);
  const [indicatorLabels, setIndicatorLabels] = useState<ProjectedIndicatorLabel[]>([]);
  const [indicatorDashboards, setIndicatorDashboards] = useState<IndicatorDashboard[]>([]);
  const sessionStatus = useAtomValue(marketSessionAtom(symbol));
  const countdown = useCountdown(
    timeframe,
    candles[candles.length - 1]?.time,
    // Missing status means the backend has not supplied an authoritative
    // session feed yet; retain the candle-clock fallback instead of hiding the
    // countdown. An explicit closed/unknown status still suppresses it.
    marketSymbol?.provider === "mt5" ? sessionStatus : undefined,
  );
  const lastQuote = useAtomValue(marketQuoteAtom(symbol));
  const precision = marketSymbol?.pricePrecision ?? 2;
  const optimizationDecision = getChartOptimizationDecision(candles.length);
  derivedDataEnabledRef.current = optimizationDecision.derivedData;

  const scheduleVersionBump = useCallback(() => {
    incrementChartPerformanceCounter("viewport.notifications");
    if (bumpRafRef.current !== null) {
      incrementChartPerformanceCounter("viewport.coalesced");
      return;
    }
    const expectedMarketSeriesKey = activeMarketSeriesKeyRef.current;
    bumpRafRef.current = requestAnimationFrame(() => {
      incrementChartPerformanceCounter("viewport.frames");
      bumpRafRef.current = null;
      if (activeMarketSeriesKeyRef.current !== expectedMarketSeriesKey) return;
      const range = chartRef.current?.timeScale().getVisibleLogicalRange() ?? null;
      visibleLogicalRangeRef.current = range;
      const activeChart = chartRef.current;
      if (activeChart && isChartPerformanceProbeEnabled()) {
        const paneMetrics = measureChartPaneMetrics(activeChart);
        incrementChartPerformanceCounter("pane.width.samples");
        if (paneMetrics.widthDrift > 1) {
          incrementChartPerformanceCounter("pane.width.mismatches");
        }
      }
      if (derivedDataEnabledRef.current) {
        const previousViewport = indicatorViewportRef.current;
        const nextViewport = resolveCandleViewport(candlesRef.current.length, range, previousViewport);
        indicatorViewportRef.current = nextViewport;
        if (nextViewport?.revision !== previousViewport?.revision) {
          incrementChartPerformanceCounter("indicator.viewport.windowShifts");
          setIndicatorViewport(nextViewport);
        } else if (nextViewport) {
          incrementChartPerformanceCounter("indicator.viewport.windowRetained");
        }
      }
      setVersion((v) => v + 1);
    });
  // Refs come from the chart runtime and therefore have stable identity.
  // They are deliberately left out of the dependency list: adding them is
  // noise and would bury real prop/state dependency mistakes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    loadMoreGenerationRef.current += 1;
    loadMoreInFlightRef.current = false;
    lastLoadMoreFirstTimeRef.current = null;
    indicatorViewportRef.current = null;
    visibleLogicalRangeRef.current = null;
    fittedRef.current = false;
    lastAutoFitLengthRef.current = 0;
    pendingMarketViewportResetRef.current = true;
    if (bumpRafRef.current !== null) {
      cancelAnimationFrame(bumpRafRef.current);
      bumpRafRef.current = null;
    }
    if (crosshairRafRef.current !== null) {
      cancelAnimationFrame(crosshairRafRef.current);
      crosshairRafRef.current = null;
    }
    pendingCrosshairRef.current = null;
    if (interactiveRef.current) setCrosshair(null);
    const chart = chartRef.current;
    // Cancel an in-flight gesture without re-enabling autoscale against the
    // previous market. The deferred controller reset below owns the one price
    // and time viewport transaction after candles and indicators reconcile.
    if (chart) endPriceScalePan(chart);
    if (autoFitRafRef.current !== null) {
      cancelAnimationFrame(autoFitRafRef.current);
      autoFitRafRef.current = null;
    }
    if (historyPrependViewportRafRef.current !== null) {
      cancelAnimationFrame(historyPrependViewportRafRef.current);
      historyPrependViewportRafRef.current = null;
    }
    if (historyPrefetchTimerRef.current !== null) {
      window.clearTimeout(historyPrefetchTimerRef.current);
      historyPrefetchTimerRef.current = null;
    }
    setIndicatorViewport(null);
  // Refs come from the chart runtime and therefore have stable identity.
  // They are deliberately left out of the dependency list: adding them is
  // noise and would bury real prop/state dependency mistakes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setCrosshair, symbol, timeframe]);

  useLayoutEffect(() => {
    candlesRef.current = candles;
  // Refs come from the chart runtime and therefore have stable identity.
  // They are deliberately left out of the dependency list: adding them is
  // noise and would bury real prop/state dependency mistakes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles]);

  useEffect(() => {
    loadMoreHistoryRef.current = onLoadMoreHistory;
  // Refs come from the chart runtime and therefore have stable identity.
  // They are deliberately left out of the dependency list: adding them is
  // noise and would bury real prop/state dependency mistakes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onLoadMoreHistory]);

  // ---- Create chart once ----
  // Chart creation, resize, price-axis pan gestures, crosshair reporting and
  // teardown all live in the runtime hook; this component only assembles.
  useChartPresentation(rt, {
    theme,
    gridVisible,
    chartSettings,
    precision,
    ready,
    registerAsMain,
    timeZone,
    timeframe,
    appLanguage,
    activeDrawingTool,
    timeLockActive: lockedTime !== null,
  });

  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (!ready || !registerAsMain || !chart) return;
    setMainChart(chart);
    setMainChartDefaultViewport(timeScaleDefaults(timeframe));
    return () => {
      if (getMainChart() === chart) setMainChart(null);
    };
  }, [chartRef, ready, registerAsMain, timeframe]);

  useChartHistoryPaging(rt, {
    ready,
    onLoadMoreHistory,
    symbol,
    timeframe,
    candleCount: candles.length,
  });

  useChartInstance(rt, {
    theme,
    gridVisible,
    timeframe,
    timeZone,
    appLanguage,
    activeDrawingTool,
    interactive,
    localGestures: localGestures ?? interactive,
    isInteractive: () => interactiveRef.current,
    precision,
    registerAsMain,
    onReady,
    setReady,
    setCrosshair,
    scheduleVersionBump,
  });

  useChartSynchronization({
    chart: ready ? chartRef.current : null,
    series: ready ? candleSeriesRef.current : null,
    container: containerRef.current,
    candles,
    slot: replayTrackSlot,
    ready,
  });

  // A persistent multi-chart preview is covered by the interactive chart while
  // its pane is active. When that cover is removed, repaint immediately even
  // when the pane kept the same CSS dimensions and ResizeObserver has no new
  // entry to deliver. This also gives newly mounted active charts a synchronous
  // first paint after their series and container are ready.
  useLayoutEffect(() => {
    const chart = chartRef.current;
    const container = containerRef.current;
    const candleSeries = candleSeriesRef.current;
    if (!chart || !container || !candleSeries || !ready) return;
    const bounds = container.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const visibleRange = chart.timeScale().getVisibleLogicalRange();
    chart.resize(
      Math.floor(bounds.width),
      Math.floor(bounds.height),
      true,
    );
    const renderedCandles = prevCandlesRef.current.length > 0
      ? prevCandlesRef.current
      : candlesRef.current;
    if (decorationsVisible && renderedCandles.length > 0) {
      const data = renderedCandles.map((candle) => ({
        time: candle.time as UTCTimestamp,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
      }));
      measureChartSeriesWrite("candle", "setData", data.length, () => {
        candleSeries.setData(data);
      });
      writeTimeScaleWhitespace(renderedCandles);
      if (visibleRange) chart.timeScale().setVisibleLogicalRange(visibleRange);
    }
    scheduleVersionBump();
  // Refs come from the chart runtime and therefore have stable identity.
  // They are deliberately left out of the dependency list: adding them is
  // noise and would bury real prop/state dependency mistakes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decorationsVisible, ready, scheduleVersionBump, writeTimeScaleWhitespace]);



  // ---- Push candle data ----
  usePriceChartCandles(rt, {
    ready,
    candles,
    replayActive,
    replayPlaying,
    replaySessionId,
    replaySpeed,
    scheduleVersionBump,
    marketSeriesKey,
    symbol,
    theme,
    timeframe,
    writeTimeScaleWhitespace,
  });

  // Chart style (candles / bars / Heikin Ashi / line / area / baseline / columns).
  useChartChartStyle(rt, {
    ready,
    candles,
    style: chartSettings.symbol.style,
    theme,
    upColor: chartSettings.symbol.body.up,
    downColor: chartSettings.symbol.body.down,
    lineColor: chartSettings.appearance.lineColor,
    lineOpacity: chartSettings.appearance.lineOpacity,
    // TradingView's live Range selector defaulted to 100 Range; each step is
    // one symbol tick, so derive the price size from active market metadata.
    rangeSize:
      marketSymbol && Number.isFinite(marketSymbol.tickSize) && marketSymbol.tickSize > 0
        ? marketSymbol.tickSize * 100
        : null,
  });

  useChartComparisons(rt, {
    ready,
    comparisons: comparisonSymbols,
    symbol,
    timeframe,
  });

  // Indicator partitioning, computation, runtime-cache subscription, pane layout
  // and the series write cycle all live in the indicator domain hook.
  const {
    paneIndicators,
    overlayLegendIndicators,
    overlayResults,
    indicatorMagnetPoints,
    overlayLegendValueText,
    paneLegendValueText,
    paneLayoutSignature,
  } = useChartIndicators(rt, {
    ready,
    theme,
    chartSettings,
    indicators,
    candles,
    indicatorRuntimeContext,
    mainPriceScaleSide,
    indicatorViewport,
    derivedDataEnabled: optimizationDecision.derivedData,
    crosshairTime: crosshair?.time ?? null,
    symbolPrecision: precision,
    setVersion,
  });



  useEffect(() => {
    const chart = chartRef.current;
    const container = containerRef.current;
    if (!chart || !container || !ready || paneIndicators.length === 0) {
      setPaneLegendLayout((current) =>
        current.signature === paneLayoutSignature && Object.keys(current.tops).length === 0
          ? current
          : { signature: paneLayoutSignature, tops: {} },
      );
      return;
    }

    let disposed = false;
    let measurementFrame: number | null = null;

    const measure = () => {
      measurementFrame = null;
      if (disposed) return;
      const chartRect = container.getBoundingClientRect();
      const panes = chart.panes();
      const tops = resolvePaneLegendTops(
        { top: chartRect.top, height: chartRect.height },
        paneIndicators.flatMap((indicator, index) => {
          const paneElement = panes[index + 1]?.getHTMLElement();
          if (!paneElement) return [];
          const rect = paneElement.getBoundingClientRect();
          return [{
            id: indicator.id,
            rect: { top: rect.top, height: rect.height },
          }];
        }),
      );
      setPaneLegendLayout((current) =>
        current.signature === paneLayoutSignature &&
        paneLegendTopsEqual(current.tops, tops)
          ? current
          : { signature: paneLayoutSignature, tops },
      );
    };

    const scheduleMeasurement = () => {
      if (disposed || measurementFrame != null) return;
      measurementFrame = requestAnimationFrame(measure);
    };

    const paneElements = chart
      .panes()
      .slice(1)
      .map((pane) => pane.getHTMLElement())
      .filter((element): element is HTMLElement => element != null);
    const observer = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(scheduleMeasurement);
    observer?.observe(container);
    paneElements.forEach((element) => observer?.observe(element));
    window.addEventListener("resize", scheduleMeasurement);
    scheduleMeasurement();

    return () => {
      disposed = true;
      if (measurementFrame != null) cancelAnimationFrame(measurementFrame);
      observer?.disconnect();
      window.removeEventListener("resize", scheduleMeasurement);
    };
  // Refs come from the chart runtime and therefore have stable identity.
  // They are deliberately left out of the dependency list: adding them is
  // noise and would bury real prop/state dependency mistakes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paneIndicators, paneLayoutSignature, ready]);

  useEffect(() => {
    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    const container = containerRef.current;
    if (!chart || !series || !container || !ready) {
      setIndicatorLabels([]);
      setIndicatorDashboards([]);
      return;
    }

    const frame = requestAnimationFrame(() => {
      const width = container.clientWidth;
      const labels = overlayResults
        .flatMap(({ result }) => result.labels ?? [])
        .filter((label) =>
          label.time == null ||
          indicatorRuntimeContext.replayCutoff == null ||
          label.time <= indicatorRuntimeContext.replayCutoff,
        );
      const dashboards = overlayResults.flatMap(({ result }) => (result.dashboard ? [result.dashboard] : []));
      const rightReserve = dashboards.length > 0 ? 238 : 96;
      setIndicatorLabels(
        labels.flatMap((label) => {
          const y = series.priceToCoordinate(label.price);
          if (y == null) return [];
          const x = label.time == null ? width - 220 : chart.timeScale().timeToCoordinate(label.time as UTCTimestamp);
          if (x == null) return [];
          const leftClip = -80;
          const rightClip = width + 80;
          if (x < leftClip || x > rightClip) return [];
          return [
            {
              key: label.key,
              text: label.text,
              color: label.color,
              backgroundColor: label.backgroundColor,
              style: label.style,
              tooltip: label.tooltip,
              x: Math.min(width - rightReserve, Math.max(4, x + 8)),
              y,
            },
          ];
        }),
      );
      setIndicatorDashboards(dashboards);
    });

    return () => cancelAnimationFrame(frame);
  // Refs come from the chart runtime and therefore have stable identity.
  // They are deliberately left out of the dependency list: adding them is
  // noise and would bury real prop/state dependency mistakes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicatorRuntimeContext.replayCutoff, overlayResults, ready, version]);

  const toggleIndicatorVisibility = (indicator: IndicatorConfig) => {
    updateIndicator({
      id: indicator.id,
      patch: { visible: indicator.visible === false },
    });
  };

  const openIndicatorSettings = (indicator: IndicatorConfig) => {
    setEditingIndicator(indicator.id);
  };

  const openIndicatorSource = (indicator: IndicatorConfig) => {
    if (!indicator.sourceCode) return;
    if (indicator.scriptId) {
      loadPineScript(indicator.scriptId);
    } else {
      setPineEditorScriptId(null);
      setPineEditorTitle(indicator.name ?? "Custom script");
      setPineEditorSource(indicator.sourceCode);
    }
    showRightPanelTab("pine");
  };

  // ---- Current price marker (symbol + price + countdown) ----
  useChartPriceLines(rt, {
    ready,
    theme,
    chartSettings,
    lastQuote,
    candles,
    countdown,
    version,
    setPriceMarker,
  });


  const ctx: ChartCtx | null = useMemo(() => {
    if (!ready || !chartRef.current || !candleSeriesRef.current) return null;
    return {
      chart: chartRef.current,
      candleSeries: candleSeriesRef.current,
      candles,
      version,
      indicatorPoints: indicatorMagnetPoints,
    };
  // Refs come from the chart runtime and therefore have stable identity.
  // They are deliberately left out of the dependency list: adding them is
  // noise and would bury real prop/state dependency mistakes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicatorMagnetPoints, ready, candles, version]);

  // ---- Right-click context menu with exact price detection ----
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [tableOpen, setTableOpen] = useState(false);
  const [seriesHidden, setSeriesHidden] = useState(false);
  const saveContextSettings = useSetAtom(saveChartSettingsAtom);
  useEffect(() => {
    candleSeriesRef.current?.applyOptions({ visible: !seriesHidden });
  }, [candleSeriesRef, ready, seriesHidden]);
  const [axisMenu, setAxisMenu] = useState<ChartAxisMenuState | null>(null);

  const onContextMenu = (e: React.MouseEvent) => {
    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    const container = containerRef.current;
    if (!chart || !series || !container) return;
    e.preventDefault(); // suppress the browser default menu

    const rect = container.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;

    const activePriceScale = chartSettings.scales.axisPosition === "left" ? "left" : "right";
    const activeScaleWidth = readPriceScaleWidth(chart, activePriceScale);
    const priceAxisWidth = Math.max(activeScaleWidth, 56);
    const timeAxisHeight = Math.max(chart.timeScale().height(), 24);
    const onPriceAxis = activePriceScale === "left"
      ? localX <= priceAxisWidth
      : rect.width - localX <= priceAxisWidth;
    const onTimeAxis = rect.height - localY <= timeAxisHeight;

    if (onPriceAxis || onTimeAxis) {
      setMenu(null);
      setAxisMenu({
        axis: onPriceAxis ? "price" : "time",
        x: e.clientX,
        y: e.clientY,
        priceScale: activePriceScale,
      });
      return;
    }
    setAxisMenu(null);

    // Price detection straight from the chart API — not a mouse-coord guess.
    const price = series.coordinateToPrice(localY);
    const timeScale = chart.timeScale();
    const plotX = localX - chartPriceScaleRawWidth(chart, "left");
    const t = timeScale.coordinateToTime(plotX);
    const candle = t == null ? undefined : candles.find((row) => row.time === Number(t));
    const candleX = t == null ? null : timeScale.timeToCoordinate(t);
    const highY = candle ? series.priceToCoordinate(candle.high) : null;
    const lowY = candle ? series.priceToCoordinate(candle.low) : null;
    const seriesHit = series.options().visible && candleX != null && highY != null && lowY != null &&
      hitChartCandle({ x: plotX, y: localY }, { x: candleX, highY, lowY, barSpacing: timeScale.options().barSpacing });
    const fallbackPrice = candles[candles.length - 1]?.close ?? 0;
    const fallbackTime = candles[candles.length - 1]?.time ?? Math.floor(Date.now() / 1000);

    setMenu({
      visible: true,
      x: e.clientX,
      y: e.clientY,
      price: price == null ? fallbackPrice : (price as number),
      time: t == null ? fallbackTime : (t as number),
      lockTime: candle?.time,
      target: seriesHit ? "series" : "plot",
    });
  };

  return (
    <div
      data-testid="price-chart-root"
      className="relative h-full min-w-0 w-full overflow-hidden"
      style={{ cursor: "default" }}
      onContextMenuCapture={interactive && decorationsVisible ? onContextMenu : undefined}
    >
      <div ref={containerRef} className="h-full w-full" />
      {ready && lockedTime !== null && chartRef.current && containerRef.current && <ChartLockedTimeLine
        chart={chartRef.current} container={containerRef.current} time={lockedTime} timeframe={timeframe}
        timeZone={timeZone} language={appLanguage} theme={theme} />}
      {seriesHidden && <button type="button" data-chart-ui className="absolute left-3 top-9 z-50 rounded bg-terminal-panel px-2 py-1 text-xs text-ink" onClick={() => setSeriesHidden(false)}>{translate("chartParity.show")}</button>}
      {tableOpen && <ChartDataTable candles={candles} symbol={symbol} precision={precision} onClose={() => setTableOpen(false)} />}
      {decorationsVisible && <ChartValueTooltip container={containerRef.current} chart={chartRef.current} candles={candles} enabled={chartValueTooltipEnabled} cursorMode={isChartValueTooltipCursor(activeDrawingTool)} />}
      {decorationsVisible && (
        <>
          {ctx && <ChartContextObj.Provider value={ctx}>{children}</ChartContextObj.Provider>}
          <IndicatorOverlay labels={indicatorLabels} dashboards={indicatorDashboards} />
          <IndicatorLegend
            className={`absolute left-2 ${tradeButtonsVisible ? "top-[74px]" : "top-8"} z-30 max-w-[calc(100%-116px)]`}
            indicators={overlayLegendIndicators}
            onToggleVisibility={toggleIndicatorVisibility}
            onSettings={openIndicatorSettings}
            onSource={openIndicatorSource}
            onRemove={(id) => removeIndicator(id)}
            valueTextById={overlayLegendValueText}
          />
          {paneIndicators.map((indicator, index) => {
            const top = paneLegendLayout.signature === paneLayoutSignature
              ? paneLegendLayout.tops[indicator.id]
              : undefined;
            if (top == null) return null;
            return (
              <div
                key={indicator.id}
                data-indicator-pane-legend={indicator.id}
                data-pane-index={index + 1}
                className="absolute left-1 z-30 max-w-[calc(100%-96px)]"
                style={{ top }}
              >
                <IndicatorLegend
                  indicators={[indicator]}
                  onToggleVisibility={toggleIndicatorVisibility}
                  onSettings={openIndicatorSettings}
                  onSource={openIndicatorSource}
                  onRemove={(id) => removeIndicator(id)}
                  valueTextById={paneLegendValueText}
                />
              </div>
            );
          })}
          {priceMarker && (
            <CurrentPriceMarker
              chart={chartRef.current}
              series={candleSeriesRef.current}
              readRenderedCandle={readRenderedCandle}
              theme={theme}
              marker={priceMarker}
              precision={precision}
              symbol={symbol}
              showSymbolName={chartSettings.scales.symbolCodeMode === "name"}
              showPlusButton={chartSettings.scales.plusButtonVisible}
              onPlusClick={(event) => setMenu({
                visible: true,
                x: event.clientX,
                y: event.clientY,
                price: readRenderedCandle()?.close ?? priceMarker.price,
                time: candles[candles.length - 1]?.time ?? Math.floor(Date.now() / 1000),
              })}
            />
          )}
          {interactive && menu && (
            <ChartContextMenu state={menu} symbol={symbol} candles={candles} onClose={() => setMenu(null)}
              onLockTime={setLockedTime} timeLockActive={lockedTime !== null} canManageDrawings={interactive && symbol === storedSymbol} onTable={() => setTableOpen(true)} onHide={() => setSeriesHidden(true)}
              axisSide={chartSettings.scales.axisPosition === "left" ? "left" : "right"}
              onAxis={() => saveContextSettings({ ...chartSettings, scales: { ...chartSettings.scales,
                axisPosition: chartSettings.scales.axisPosition === "left" ? "right" : "left" } })} />
          )}
          {interactive && axisMenu && chartRef.current && (
            <ChartAxisContextMenu
              chart={chartRef.current}
              state={axisMenu}
              quote={lastQuote}
              onClose={() => setAxisMenu(null)}
            />
          )}
          {interactive && <ChartSettingsDialog />}
        </>
      )}
    </div>
  );
}
