"use client";

import { useCallback, useEffect } from "react";
import {
  CandlestickSeries,
  LineSeries,
  createChart,
  type IChartApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Timeframe } from "@/types";
import type { AppLanguage } from "@/i18n/localization";
import { APP_LOCALES } from "@/i18n/localization";
import { invalidateIndicatorHistoryContext } from "@/services/indicatorRuntimeCache";
import { installChartBenchmarkHarness } from "@/services/chartBenchmarkHarness";
import { installChartRenderSync } from "../chartRenderSync";
import { installChartViewportController } from "../chartViewportController";
import { installChartViewportHistory } from "../chartViewportHistory";
import { installChartInteractionTestHarness } from "../chartInteractionTestHarness";
import { subscribeChartViewportEvents } from "../chartViewportEvents";
import { createResizeScheduler } from "../chartResizeScheduler";
import { setMainChartDefaultViewport } from "../chartRegistry";
import { chartColors, makeTimeFormatter } from "../chartTheme";
import {
  candlestickOptions,
  gridOptions,
  layoutOptions,
  mainPriceScaleOptions,
  timeScaleDefaults,
  timeScaleOptions,
} from "../chartVisualProfile";
import {
  applyResponsiveMaxBarSpacing,
} from "../chartZoomLimits";
import {
  beginPriceScalePan,
  continuePriceScalePan,
  endPriceScalePan,
} from "../chartPriceScalePan";
import { removeChartAfterCurrentStack } from "../chartLifecycle";
import { crosshairTimeToTimestamp } from "../crosshairSynchronization";
import { drawingCursorCrosshairOptions } from "../priceChartModel";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";
import type { Candle } from "@/types";

let chartRuntimeInstanceSequence = 0;

/** Everything the chart instance needs from the component's render scope. */
export type ChartInstanceOptions = {
  theme: "light" | "dark";
  gridVisible: boolean;
  timeframe: Timeframe;
  timeZone?: string;
  appLanguage: AppLanguage;
  activeDrawingTool: Parameters<typeof drawingCursorCrosshairOptions>[1];
  interactive: boolean;
  localGestures: boolean;
  isInteractive: () => boolean;
  precision: number;
  registerAsMain: boolean;
  onReady?: (chart: IChartApi | null) => void;
  setReady: (ready: boolean) => void;
  setCrosshair: (value: { time: number; candle: Candle | null } | null) => void;
  scheduleVersionBump: () => void;
};

/**
 * Owns the Lightweight Charts instance for its whole lifetime: creation with the
 * right options, the price-axis pan gesture, crosshair reporting, the resize
 * observer, the test/benchmark harnesses, and teardown.
 *
 * Runs exactly once per mount (empty dependency array, matching the previous
 * inline effect). Every value it needs at creation time is read from the render
 * scope on that first pass; later changes are picked up by the presentation and
 * data hooks, which is why this one can stay mount-only.
 */
export function useChartInstance(
  runtime: ChartRuntimeRefs,
  options: ChartInstanceOptions,
) {
  const {
    container: containerRef,
    chart: chartRef,
    viewport: viewportControllerRef,
    candleSeries: candleSeriesRef,
    timeScaleWhitespaceSeries: timeScaleWhitespaceSeriesRef,
    timeScaleWhitespaceKey: timeScaleWhitespaceKeyRef,
    indSeries: indSeriesRef,
    indStructure: indStructureRef,
    indStyle: indStyleRef,
    indData: indDataRef,
    indVolumeCeiling: indVolumeCeilingRef,
    candles: candlesRef,
    candleByTime: candleByTimeRef,
    chartStyleSourceTimeByTime: chartStyleSourceTimeByTimeRef,
    lastCrosshairTime: lastCrosshairTimeRef,
    pendingCrosshair: pendingCrosshairRef,
    crosshairRaf: crosshairRafRef,
    bumpRaf: bumpRafRef,
    candleAnimationRaf: candleAnimationRafRef,
    autoFitRaf: autoFitRafRef,
    replayViewportInitRaf: replayViewportInitRafRef,
    historyPrependViewportRaf: historyPrependViewportRafRef,
    indicatorRuntimeContext: indicatorRuntimeContextRef,
    appliedTimeframe: appliedTimeframeRef,
  } = runtime;

  const {
    theme,
    gridVisible,
    timeframe,
    timeZone,
    appLanguage,
    activeDrawingTool,
    interactive,
    localGestures,
    isInteractive,
    precision,
    registerAsMain,
    onReady,
    setReady,
    setCrosshair,
    scheduleVersionBump,
  } = options;

  useEffect(() => {
    if (!containerRef.current) return;
    const chartContainer = containerRef.current;
    const initialBounds = chartContainer.getBoundingClientRect();
    const defaultViewport = timeScaleDefaults(timeframe);
    if (registerAsMain) setMainChartDefaultViewport(defaultViewport);
    appliedTimeframeRef.current = timeframe;
    const chart = createChart(chartContainer, {
      autoSize: false,
      width: Math.max(1, Math.floor(initialBounds.width)),
      height: Math.max(1, Math.floor(initialBounds.height)),
      layout: {
        ...layoutOptions(theme),
        panes: {
          separatorColor: chartColors(theme).border,
          separatorHoverColor: chartColors(theme).crosshair,
          enableResize: true,
        },
      },
      grid: gridOptions(theme, gridVisible),
      rightPriceScale: mainPriceScaleOptions(theme),
      leftPriceScale: { visible: false },
      timeScale: timeScaleOptions(theme, timeframe, timeZone, appLanguage),
      localization: {
        locale: APP_LOCALES[appLanguage],
        // Floating crosshair time tooltip — HH:mm intraday, date for daily.
        timeFormatter: makeTimeFormatter(timeframe, timeZone, appLanguage),
      },
      crosshair: drawingCursorCrosshairOptions(theme, activeDrawingTool),
      handleScroll: {
        mouseWheel: localGestures,
        pressedMouseMove: localGestures,
        horzTouchDrag: localGestures,
        vertTouchDrag: localGestures,
      },
      handleScale: {
        mouseWheel: localGestures,
        pinch: localGestures,
        // Own price-axis scaling in Pointer Events so a release lost during
        // blur/cancel cannot strand Lightweight Charts' private scale snapshot.
        axisPressedMouseMove: {
          time: localGestures,
          price: false,
        },
        axisDoubleClickReset: localGestures,
      },
      kineticScroll: {
        // TradingView desktop pan stops when the mouse is released. Keep touch
        // inertia for touch input, but do not let a mouse drag coast across candles.
        mouse: false,
        touch: true,
      },
    });
    const chartRoot = chartContainer.parentElement;
    const chartInstanceId = `chart-runtime-${++chartRuntimeInstanceSequence}`;
    chartRoot?.setAttribute("data-chart-instance-id", chartInstanceId);
    const diagnosticRangesEnabled = process.env.NODE_ENV !== "production";
    let disposed = false;
    let diagnosticPaintRaf: number | null = null;
    const syncVisibleRanges = () => {
      if (!diagnosticRangesEnabled || disposed || !chartRoot) return;
      const timeScale = chart.timeScale();
      chartRoot.setAttribute(
        "data-chart-visible-time-range",
        JSON.stringify(timeScale.getVisibleRange() ?? null),
      );
      chartRoot.setAttribute(
        "data-chart-visible-logical-range",
        JSON.stringify(timeScale.getVisibleLogicalRange() ?? null),
      );
    };
    applyResponsiveMaxBarSpacing(chart);

    const candleSeries = chart.addSeries(CandlestickSeries, candlestickOptions(theme, precision));
    if (diagnosticRangesEnabled) {
      chart.timeScale().subscribeVisibleLogicalRangeChange(syncVisibleRanges);
      candleSeries.subscribeDataChanged(syncVisibleRanges);
      syncVisibleRanges();
      // Catch the first settled frame as well as later data and viewport events.
      diagnosticPaintRaf = requestAnimationFrame(syncVisibleRanges);
    }
    const uninstallRenderSync = installChartRenderSync(chart, candleSeries);
    // Added straight after the candles so the time scale always carries the
    // whitespace points that keep the axis/grid painted over the right offset.
    // It paints nothing: no line, no last-value label, no price line, and it is
    // excluded from the price scale's autoscale.
    const timeScaleWhitespaceSeries = chart.addSeries(LineSeries, {
      lineVisible: false,
      lastValueVisible: false,
      priceLineVisible: false,
      crosshairMarkerVisible: false,
      autoscaleInfoProvider: () => null,
    });
    timeScaleWhitespaceSeriesRef.current = timeScaleWhitespaceSeries;
    timeScaleWhitespaceKeyRef.current = null;

    chartRef.current = chart;
    const viewportController = installChartViewportController(chart);
    const stopViewportHistory = localGestures
      ? installChartViewportHistory(
          chart,
          chartContainer,
          viewportController,
          () => runtime.activeMarketSeriesKey.current,
          () => candlesRef.current.at(-1)?.time as UTCTimestamp | undefined,
          scheduleVersionBump,
        )
      : () => undefined;
    viewportControllerRef.current = viewportController;
    candleSeriesRef.current = candleSeries;
    setReady(true);
    onReady?.(chart);

    const resizeScheduler = createResizeScheduler((width, height) => {
      if (disposed || chartRef.current !== chart) return;
      // Coalesce ResizeObserver bursts so Lightweight Charts performs one
      // layout/canvas transaction per frame using the latest settled size.
      chart.resize(width, height, true);
      applyResponsiveMaxBarSpacing(chart);
      scheduleVersionBump();
    });
    const unsubscribeViewportEvents = subscribeChartViewportEvents(chart, (source) => {
      if (disposed) return;
      if (source === "input") viewportController.beginUserInteraction();
      scheduleVersionBump();
    });
    const handlePriceScalePanStart = (event: PointerEvent) => {
      if (localGestures) beginPriceScalePan(chart, event);
    };
    const handlePriceScalePanMove = (event: PointerEvent) => {
      if (
        localGestures &&
        continuePriceScalePan(chart, event) !== null
      ) {
        scheduleVersionBump();
      }
    };
    const handlePriceScalePanEnd = (event: PointerEvent) => {
      if (localGestures) endPriceScalePan(chart, event);
    };
    const handlePriceScalePanBlur = () => endPriceScalePan(chart);
    const handlePriceScalePanVisibilityChange = () => {
      if (document.visibilityState !== "visible") endPriceScalePan(chart);
    };
    chartContainer.addEventListener("pointerdown", handlePriceScalePanStart, true);
    window.addEventListener("pointermove", handlePriceScalePanMove, true);
    window.addEventListener("pointerup", handlePriceScalePanEnd, true);
    window.addEventListener("pointercancel", handlePriceScalePanEnd, true);
    chartContainer.addEventListener(
      "lostpointercapture",
      handlePriceScalePanEnd,
      true,
    );
    window.addEventListener("blur", handlePriceScalePanBlur);
    document.addEventListener(
      "visibilitychange",
      handlePriceScalePanVisibilityChange,
    );
    const uninstallBenchmarkHarness = interactive
      ? installChartBenchmarkHarness(chart, () => candlesRef.current.length)
      : () => undefined;
    const uninstallInteractionHarness = interactive
      ? installChartInteractionTestHarness({
          chart,
          viewport: viewportController,
          candleCount: () => candlesRef.current.length,
          firstCandleTime: () => candlesRef.current[0]?.time ?? null,
          lastCrosshairTime: () => lastCrosshairTimeRef.current,
          invalidateIndicatorHistory: () => {
            const context = indicatorRuntimeContextRef.current;
            if (context.symbol && context.timeframe) {
              invalidateIndicatorHistoryContext(context.symbol, context.timeframe);
            }
          },
        })
      : () => undefined;

    const handleCrosshairMove: Parameters<IChartApi["subscribeCrosshairMove"]>[0] = (param) => {
      if (disposed) return;
      const axisTimestamp = crosshairTimeToTimestamp(param.time);
      const mappedSourceTime = axisTimestamp == null
        ? undefined
        : chartStyleSourceTimeByTimeRef.current.get(axisTimestamp);
      const timestamp = mappedSourceTime ?? axisTimestamp;
      lastCrosshairTimeRef.current = timestamp;
      const value = timestamp == null
        ? null
        : (() => {
            const data = param.seriesData.get(candleSeries) as Candle | undefined;
            const sourceCandle = candleByTimeRef.current.get(timestamp);
            const candle = mappedSourceTime !== undefined
              ? sourceCandle ?? null
              : data
                ? {
                    ...(sourceCandle ?? data),
                    ...data,
                    volume: sourceCandle?.volume ?? 0,
                  }
                : null;
            return {
              time: timestamp,
              candle,
            };
          })();
      pendingCrosshairRef.current = { value, sourceActive: isInteractive() };
      if (crosshairRafRef.current !== null) return;
      const frame = requestAnimationFrame(() => {
        if (crosshairRafRef.current !== frame) return;
        crosshairRafRef.current = null;
        const pending = pendingCrosshairRef.current;
        pendingCrosshairRef.current = null;
        if (pending?.sourceActive && isInteractive()) setCrosshair(pending.value);
      });
      crosshairRafRef.current = frame;
    };

    const ro = new ResizeObserver((entries) => {
      if (disposed || chartRef.current !== chart) return;
      const bounds = entries[0]?.contentRect;
      if (!bounds || bounds.width <= 0 || bounds.height <= 0) return;
      resizeScheduler.schedule(
        Math.floor(bounds.width),
        Math.floor(bounds.height),
      );
    });
    chart.subscribeCrosshairMove(handleCrosshairMove);
    ro.observe(chartContainer);

    const indStore = indSeriesRef.current;
    const indStructureStore = indStructureRef.current;
    const indStyleStore = indStyleRef.current;
    const indDataStore = indDataRef.current;
    const indVolumeCeilingStore = indVolumeCeilingRef.current;
    return () => {
      disposed = true;
      if (diagnosticPaintRaf !== null) {
        cancelAnimationFrame(diagnosticPaintRaf);
        diagnosticPaintRaf = null;
      }
      if (diagnosticRangesEnabled) {
        chart.timeScale().unsubscribeVisibleLogicalRangeChange(syncVisibleRanges);
        candleSeries.unsubscribeDataChanged(syncVisibleRanges);
      }
      ro.disconnect();
      resizeScheduler.cancel();
      uninstallInteractionHarness();
      uninstallBenchmarkHarness();
      unsubscribeViewportEvents();
      stopViewportHistory();
      uninstallRenderSync();
      chartContainer.removeEventListener("pointerdown", handlePriceScalePanStart, true);
      window.removeEventListener("pointermove", handlePriceScalePanMove, true);
      window.removeEventListener("pointerup", handlePriceScalePanEnd, true);
      window.removeEventListener("pointercancel", handlePriceScalePanEnd, true);
      chartContainer.removeEventListener(
        "lostpointercapture",
        handlePriceScalePanEnd,
        true,
      );
      window.removeEventListener("blur", handlePriceScalePanBlur);
      document.removeEventListener(
        "visibilitychange",
        handlePriceScalePanVisibilityChange,
      );
      endPriceScalePan(chart);
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      if (bumpRafRef.current !== null) {
        cancelAnimationFrame(bumpRafRef.current);
        bumpRafRef.current = null;
      }
      if (crosshairRafRef.current !== null) {
        cancelAnimationFrame(crosshairRafRef.current);
        crosshairRafRef.current = null;
      }
      pendingCrosshairRef.current = null;
      if (candleAnimationRafRef.current !== null) {
        cancelAnimationFrame(candleAnimationRafRef.current);
        candleAnimationRafRef.current = null;
      }
      if (autoFitRafRef.current !== null) {
        cancelAnimationFrame(autoFitRafRef.current);
        autoFitRafRef.current = null;
      }
      if (replayViewportInitRafRef.current !== null) {
        cancelAnimationFrame(replayViewportInitRafRef.current);
        replayViewportInitRafRef.current = null;
      }
      if (historyPrependViewportRafRef.current !== null) {
        cancelAnimationFrame(historyPrependViewportRafRef.current);
        historyPrependViewportRafRef.current = null;
      }
      chartRef.current = null;
      if (chartRoot?.getAttribute("data-chart-instance-id") === chartInstanceId) {
        chartRoot.removeAttribute("data-chart-instance-id");
        chartRoot.removeAttribute("data-chart-visible-time-range");
        chartRoot.removeAttribute("data-chart-visible-logical-range");
      }
      candleSeriesRef.current = null;
      timeScaleWhitespaceSeriesRef.current = null;
      timeScaleWhitespaceKeyRef.current = null;
      onReady?.(null);
      viewportController.destroy();
      viewportControllerRef.current = null;
      indStore.clear();
      indStructureStore.clear();
      indStyleStore.clear();
      indDataStore.clear();
      indVolumeCeilingStore.clear();
      setReady(false);
      removeChartAfterCurrentStack(chart);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
