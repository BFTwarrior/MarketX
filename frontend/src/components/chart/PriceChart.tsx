"use client";
import { useMemo, useRef, useState } from "react";
import type { IChartApi } from "lightweight-charts";
import { drawingChartIdAtom, drawingLayoutIdAtom } from "@/store/chart/chartAtoms";
import { chartPanesAtom } from "@/store/replayLayoutStore";
import { drawingHistoryScopeKey } from "./drawing/history/CommandManager";
import { CandleFeedNotice } from "./CandleFeedNotice";
import type { Candle, IndicatorConfig, LoadMoreHistoryResult, Timeframe } from "@/types";
import { useAtomValue, useSetAtom } from "jotai";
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
import type { CandleViewport } from "@/services/candleViewport";
import { getChartOptimizationDecision } from "@/services/chartOptimizationRollout";
import {
  replayCutoffFromVisibleThrough,
  type IndicatorRuntimeContext,
} from "@/services/indicatorRuntimePolicy";
import { useCountdown } from "@/hooks/useCountdown";
import { marketQuoteAtom, marketSessionAtom } from "@/store/marketDataStore";
import { ChartContextObj, type ChartCtx } from "./ChartContext";
import { ChartContextMenu } from "./ChartContextMenu";
import { ChartLockedTimeLine } from "./ChartLockedTimeLine";
import { ChartDataTable } from "./ChartDataTable";
import { ChartAxisContextMenu } from "./ChartAxisContextMenu";
import { ChartSettingsLauncher } from "./settings/ChartSettingsLauncher";
import { chartSettingsAtom, saveChartSettingsAtom } from "@/store/chartSettingsStore";
import { CHART_TRADE_BUTTONS_ENABLED } from "@/config/featureFlags";
import { appLanguageAtom } from "@/store/localeStore";
import { IndicatorLegend } from "./IndicatorLegend";
import { chartPriceScaleSide } from "./chartPriceScaleSide";
import type { CurrentPriceMarkerState } from "./priceChartModel";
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
import { useChartComparisons } from "./runtime/useChartComparisons";
import { useChartViewportSync } from "./runtime/useChartViewportSync";
import { useChartIndicatorOverlays } from "./runtime/useChartIndicatorOverlays";
import { useChartContextMenus } from "./runtime/useChartContextMenus";
import { useChartSynchronization } from "./useChartSynchronization";
import { useComparisonSymbols } from "@/store/comparisonStore";
import { isChartValueTooltipCursor } from "./chartValueTooltipModel";
import { ChartValueTooltip } from "./ChartValueTooltip";
import { chartValueTooltipEnabledAtom } from "@/store/chartValueTooltipStore";

export interface PriceChartProps {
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
}

function useChartInputs({
  candles,
  indicatorsOverride,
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
}: PriceChartProps) {
  const rt = useChartRuntimeRefs();
  const interactiveRef = useRef(interactive);
  interactiveRef.current = interactive;

  const activeDrawingTool = useAtomValue(activeToolAtom);
  const chartValueTooltipEnabled = useAtomValue(chartValueTooltipEnabledAtom);
  const theme = useAtomValue(themeAtom);
  const gridVisible = useAtomValue(gridVisibleAtom);
  const chartSettings = useAtomValue(chartSettingsAtom);
  const appLanguage = useAtomValue(appLanguageAtom);
  const storedSymbol = useAtomValue(symbolAtom);
  const storedTimeframe = useAtomValue(timeframeAtom);
  const storedIndicators = useAtomValue(activeIndicatorsAtom);
  const comparisonSymbols = useComparisonSymbols();
  const crosshair = useAtomValue(crosshairAtom);

  const setCrosshair = useSetAtom(setCrosshairAtom);
  const saveContextSettings = useSetAtom(saveChartSettingsAtom);

  const symbol = symbolOverride ?? storedSymbol;
  const timeframe = timeframeOverride ?? storedTimeframe;
  const marketSeriesKey = `${symbol}:${timeframe}`;
  rt.activeMarketSeriesKey.current = marketSeriesKey;
  const marketSymbol = useMarketSymbol(symbol);
  const indicators = indicatorsOverride ?? storedIndicators;

  const replayProjection = useReplayClientProjection();
  const replaySnapshot = replayProjection.snapshot;
  const replayTrack = replaySnapshot?.tracks.find((track) => track.slot === replayTrackSlot);
  const replaySessionId = replayTrack ? replaySnapshot?.id ?? null : null;
  rt.activeReplaySession.current = replaySessionId;
  const replayActive = Boolean(replayTrack);
  const replayPlaying = replayActive && replaySnapshot?.status === "playing";
  const replaySpeed = replaySnapshot?.speed ?? 1;

  const indicatorRuntimeContext = useMemo<IndicatorRuntimeContext>(() => {
    const context: IndicatorRuntimeContext = {
      symbol,
      timeframe,
      symbolType: marketSymbol?.assetClass,
      mintick: marketSymbol?.tickSize,
      timezone: timeZone && timeZone !== "exchange" ? timeZone : undefined,
    };
    if (!replayActive || !replaySessionId) return context;
    const replayCutoff = replayCutoffFromVisibleThrough(replayTrack?.visibleThrough);
    return replayCutoff == null ? { ...context, replaySessionId } : { ...context, replaySessionId, replayCutoff };
  }, [marketSymbol?.assetClass, marketSymbol?.tickSize, replayActive, replaySessionId, replayTrack?.visibleThrough, symbol, timeframe, timeZone]);
  rt.indicatorRuntimeContext.current = indicatorRuntimeContext;

  const [lockedTime, setLockedTime] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [version, setVersion] = useState(0);
  const [indicatorViewport, setIndicatorViewport] = useState<CandleViewport | null>(null);
  const [priceMarker, setPriceMarker] = useState<CurrentPriceMarkerState | null>(null);

  const sessionStatus = useAtomValue(marketSessionAtom(symbol));
  const countdown = useCountdown(
    timeframe,
    candles[candles.length - 1]?.time,
    marketSymbol?.provider === "mt5" ? sessionStatus : undefined,
  );
  const lastQuote = useAtomValue(marketQuoteAtom(symbol));
  const precision = typeof chartSettings.scales.precision === "number"
    ? chartSettings.scales.precision : marketSymbol?.pricePrecision ?? 2;
  const optimizationDecision = getChartOptimizationDecision(candles.length);
  rt.derivedDataEnabled.current = optimizationDecision.derivedData;
  const mainPriceScaleSide = chartPriceScaleSide(chartSettings.scales.axisPosition);
  const tradeButtonsVisible =
    CHART_TRADE_BUTTONS_ENABLED &&
    chartSettings.status.buySellButtonsVisible &&
    chartSettings.trading.buySellButtonsVisible;

  return {
    rt, interactiveRef, activeDrawingTool, chartValueTooltipEnabled, theme, gridVisible, chartSettings,
    appLanguage, storedSymbol, comparisonSymbols, crosshair, setCrosshair, saveContextSettings, symbol,
    timeframe, marketSeriesKey, marketSymbol, indicators, replaySessionId, replayActive, replayPlaying,
    replaySpeed, indicatorRuntimeContext, lockedTime, setLockedTime, ready, setReady, version, setVersion,
    indicatorViewport, setIndicatorViewport, priceMarker, setPriceMarker, countdown, lastQuote, precision,
    optimizationDecision, mainPriceScaleSide, tradeButtonsVisible, candles, onLoadMoreHistory, onReady,
    timeZone, replayTrackSlot, interactive, localGestures, registerAsMain, decorationsVisible,
  };
}

function useChartRuntime(inputs: ReturnType<typeof useChartInputs>) {
  const {
    rt, interactiveRef, activeDrawingTool, theme, gridVisible, chartSettings, appLanguage, comparisonSymbols,
    setCrosshair, symbol, timeframe, marketSeriesKey, marketSymbol, replaySessionId, replayActive,
    replayPlaying, replaySpeed, lockedTime, ready, setReady, setVersion, setIndicatorViewport, precision,
    candles, onLoadMoreHistory, onReady, timeZone, replayTrackSlot, interactive, localGestures,
    registerAsMain, decorationsVisible,
  } = inputs;
  const { writeTimeScaleWhitespace, readRenderedCandle, scheduleVersionBump } = useChartViewportSync({
    rt,
    candles,
    onLoadMoreHistory,
    symbol,
    timeframe,
    ready,
    registerAsMain,
    decorationsVisible,
    interactiveRef,
    setCrosshair,
    setIndicatorViewport,
    setVersion,
  });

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
  useChartHistoryPaging(rt, { ready, onLoadMoreHistory, symbol, timeframe, candleCount: candles.length });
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
    chart: ready ? rt.chart.current : null,
    series: ready ? rt.candleSeries.current : null,
    container: rt.container.current,
    candles,
    slot: replayTrackSlot,
    ready,
  });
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
  const menus = useChartContextMenus({ rt, ready, candles, chartSettings, slot: replayTrackSlot });
  useChartChartStyle(rt, {
    ready,
    candles,
    // Unmount the secondary price overlay too when the main candle series is hidden.
    style: menus.seriesHidden ? "candles" : chartSettings.symbol.style,
    theme,
    upColor: chartSettings.symbol.body.up,
    downColor: chartSettings.symbol.body.down,
    lineColor: chartSettings.appearance.lineColor,
    lineOpacity: chartSettings.appearance.lineOpacity,
    rangeSize: marketSymbol && Number.isFinite(marketSymbol.tickSize) && marketSymbol.tickSize > 0 ? marketSymbol.tickSize * 100 : null,
  });
  useChartComparisons(rt, { ready, comparisons: comparisonSymbols, symbol, timeframe });

  return { menus, readRenderedCandle };
}

function usePlotIndicators(inputs: ReturnType<typeof useChartInputs>) {
  const {
    rt, ready, theme, chartSettings, indicators, candles, indicatorRuntimeContext, mainPriceScaleSide,
    indicatorViewport, optimizationDecision, crosshair, precision, setVersion, version, lastQuote,
    countdown, setPriceMarker,
  } = inputs;
  const updateIndicator = useSetAtom(updateIndicatorAtom);
  const removeIndicator = useSetAtom(removeIndicatorAtom);
  const setEditingIndicator = useSetAtom(setEditingIndicatorAtom);
  const loadPineScript = useSetAtom(loadPineScriptAtom);
  const setPineEditorScriptId = useSetAtom(pineEditorScriptIdAtom);
  const setPineEditorTitle = useSetAtom(pineEditorTitleAtom);
  const setPineEditorSource = useSetAtom(pineEditorSourceAtom);
  const showRightPanelTab = useSetAtom(showRightPanelTabAtom);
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

  const {
    paneLegendLayout,
    indicatorLabels,
    indicatorDashboards,
    toggleIndicatorVisibility,
    openIndicatorSettings,
    openIndicatorSource,
  } = useChartIndicatorOverlays({
    rt,
    ready,
    version,
    replayCutoff: indicatorRuntimeContext.replayCutoff,
    paneIndicators,
    paneLayoutSignature,
    overlayResults,
    updateIndicator,
    setEditingIndicator,
    loadPineScript,
    setPineEditorScriptId,
    setPineEditorTitle,
    setPineEditorSource,
    showRightPanelTab,
  });

  useChartPriceLines(rt, { ready, theme, chartSettings, lastQuote, candles, countdown, version, setPriceMarker });

  const ctx: ChartCtx | null = useMemo(() => {
    if (!ready || !rt.chart.current || !rt.candleSeries.current) return null;
    return {
      chart: rt.chart.current,
      candleSeries: rt.candleSeries.current,
      candles,
      version,
      indicatorPoints: indicatorMagnetPoints,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicatorMagnetPoints, ready, candles, version]);

  return {
    ctx, overlayLegendIndicators, toggleIndicatorVisibility, openIndicatorSettings, openIndicatorSource,
    removeIndicator, overlayLegendValueText, paneIndicators, paneLegendLayout, paneLayoutSignature,
    paneLegendValueText, indicatorLabels, indicatorDashboards,
  };
}

/**
 * Main candlestick chart. Plots the supplied (replay-aware) candles, overlays
 * non-pane indicators, reports the crosshair, and exposes an imperative
 * ChartContext so overlay layers (drawings, SMC) can convert price/time to
 * pixel coordinates and repaint in lock-step with pan/zoom.
 */
export function PriceChart(props: PriceChartProps) {
  const inputs = useChartInputs(props);
  const layoutId = useAtomValue(drawingLayoutIdAtom);
  const chartId = useAtomValue(drawingChartIdAtom);
  const panes = useAtomValue(chartPanesAtom);
  const owner = panes.find(pane => pane.slot === props.replayTrackSlot)?.id ?? chartId;
  const {
    rt, ready, lockedTime, timeframe, timeZone, appLanguage, theme, candles, symbol, precision,
    chartValueTooltipEnabled, activeDrawingTool, tradeButtonsVisible, priceMarker, storedSymbol, marketSymbol,
    chartSettings, saveContextSettings, setLockedTime, lastQuote, interactive, decorationsVisible,
  } = inputs;
  const { children } = props;
  const { menus, readRenderedCandle } = useChartRuntime(inputs);
  const { menu, setMenu, tableOpen, setTableOpen, seriesHidden, setSeriesHidden, axisMenu, setAxisMenu, onContextMenu } = menus;
  const {
    ctx, overlayLegendIndicators, toggleIndicatorVisibility, openIndicatorSettings, openIndicatorSource,
    removeIndicator, overlayLegendValueText, paneIndicators, paneLegendLayout, paneLayoutSignature,
    paneLegendValueText, indicatorLabels, indicatorDashboards,
  } = usePlotIndicators(inputs);

  return (
    <div
      data-testid="price-chart-root"
      className="relative h-full min-w-0 w-full overflow-hidden"
      style={{ cursor: "default" }}
      onContextMenuCapture={interactive && decorationsVisible ? onContextMenu : undefined}
    >
      <div
        ref={rt.container}
        data-history-scope={drawingHistoryScopeKey(layoutId, owner, inputs.symbol)}
        id="marketx.chart.plot"
        data-marketx-automation-id="marketx.chart.plot"
        className="h-full w-full"
      />
      {!inputs.replayActive && <CandleFeedNotice symbol={symbol} timeframe={timeframe} />}
      {ready && lockedTime !== null && rt.chart.current && rt.container.current && (
        <ChartLockedTimeLine chart={rt.chart.current} container={rt.container.current} time={lockedTime} timeframe={timeframe} timeZone={timeZone} language={appLanguage} theme={theme} />
      )}
      {tableOpen && <ChartDataTable candles={candles} symbol={symbol} precision={precision} onClose={() => setTableOpen(false)} />}
      {decorationsVisible && (
        <ChartValueTooltip container={rt.container.current} chart={rt.chart.current} candles={candles} enabled={chartValueTooltipEnabled} cursorMode={isChartValueTooltipCursor(activeDrawingTool)} />
      )}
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
            const top = paneLegendLayout.signature === paneLayoutSignature ? paneLegendLayout.tops[indicator.id] : undefined;
            if (top == null) return null;
            return (
              <div key={indicator.id} data-indicator-pane-legend={indicator.id} data-pane-index={index + 1} className="absolute left-1 z-30 max-w-[calc(100%-96px)]" style={{ top }}>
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
          {!seriesHidden && priceMarker && (
            <CurrentPriceMarker
              chart={rt.chart.current}
              series={rt.candleSeries.current}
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
            <ChartContextMenu
              state={menu}
              symbol={symbol}
              precision={precision}
              candles={candles}
              onClose={() => setMenu(null)}
              onLockTime={setLockedTime}
              timeLockActive={lockedTime !== null}
              canManageDrawings={interactive && symbol === storedSymbol}
              onTable={() => setTableOpen(true)}
              onHide={() => setSeriesHidden(true)}
              axisSide={chartSettings.scales.axisPosition === "left" ? "left" : "right"}
              onAxis={() => saveContextSettings({
                ...chartSettings,
                scales: { ...chartSettings.scales, axisPosition: chartSettings.scales.axisPosition === "left" ? "right" : "left" },
              })}
            />
          )}
          {interactive && axisMenu && rt.chart.current && (
            <ChartAxisContextMenu chart={rt.chart.current} state={axisMenu} quote={lastQuote} onClose={() => setAxisMenu(null)} />
          )}
          {interactive && <ChartSettingsLauncher chart={rt.chart.current} market={marketSymbol} symbol={symbol} quote={lastQuote} />}
        </>
      )}
    </div>
  );
}
