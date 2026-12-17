"use client";

import { useCallback, useEffect, useLayoutEffect, type MutableRefObject } from "react";
import type { UTCTimestamp } from "lightweight-charts";
import type { Candle, LoadMoreHistoryResult, Timeframe } from "@/types";
import { resolveCandleViewport, type CandleViewport } from "@/services/candleViewport";
import {
  incrementChartPerformanceCounter,
  isChartPerformanceProbeEnabled,
  measureChartSeriesWrite,
} from "@/services/chartPerformanceProbe";
import { measureChartPaneMetrics } from "../chartPaneMetrics";
import { endPriceScalePan } from "../chartPriceScalePan";
import { getMainChart, setMainChart, setMainChartDefaultViewport } from "../chartRegistry";
import { timeScaleDefaults } from "../chartVisualProfile";
import { candleIntervalSeconds, timeScaleWhitespacePoints } from "../timeScaleWhitespace";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";

interface UseChartViewportSyncOptions {
  rt: ChartRuntimeRefs;
  candles: Candle[];
  onLoadMoreHistory?: () => Promise<LoadMoreHistoryResult | void> | LoadMoreHistoryResult | void;
  symbol: string;
  timeframe: Timeframe;
  ready: boolean;
  registerAsMain: boolean;
  decorationsVisible: boolean;
  interactiveRef: MutableRefObject<boolean>;
  setCrosshair: (value: null) => void;
  setIndicatorViewport: (viewport: CandleViewport | null) => void;
  setVersion: (updater: (v: number) => number) => void;
}

type ViewportSyncCallbacks = {
  writeTimeScaleWhitespace: (source: readonly Candle[]) => void;
  readRenderedCandle: () => Candle | null;
  scheduleVersionBump: () => void;
};

function useViewportSyncCallbacks(options: UseChartViewportSyncOptions): ViewportSyncCallbacks {
  const { rt, setIndicatorViewport, setVersion } = options;
  const writeTimeScaleWhitespace = useCallback((source: readonly Candle[]) => {
    const series = rt.timeScaleWhitespaceSeries.current;
    if (!series) return;
    const interval = candleIntervalSeconds(source);
    const key =
      source.length > 0 && interval !== null
        ? `${source[source.length - 1].time}:${interval}`
        : "none";
    if (rt.timeScaleWhitespaceKey.current === key) return;
    rt.timeScaleWhitespaceKey.current = key;
    series.setData(interval !== null ? timeScaleWhitespacePoints(source) : []);
  // Refs come from the chart runtime and have stable identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const readRenderedCandle = useCallback(() => rt.renderedLatestCandle.current, [rt]);

  const scheduleVersionBump = useCallback(() => {
    incrementChartPerformanceCounter("viewport.notifications");
    if (rt.bumpRaf.current !== null) {
      incrementChartPerformanceCounter("viewport.coalesced");
      return;
    }
    const expectedMarketSeriesKey = rt.activeMarketSeriesKey.current;
    rt.bumpRaf.current = requestAnimationFrame(() => {
      incrementChartPerformanceCounter("viewport.frames");
      rt.bumpRaf.current = null;
      if (rt.activeMarketSeriesKey.current !== expectedMarketSeriesKey) return;
      const range = rt.chart.current?.timeScale().getVisibleLogicalRange() ?? null;
      rt.visibleLogicalRange.current = range;
      const activeChart = rt.chart.current;
      if (activeChart && isChartPerformanceProbeEnabled()) {
        const paneMetrics = measureChartPaneMetrics(activeChart);
        incrementChartPerformanceCounter("pane.width.samples");
        if (paneMetrics.widthDrift > 1) {
          incrementChartPerformanceCounter("pane.width.mismatches");
        }
      }
      if (rt.derivedDataEnabled.current) {
        const previousViewport = rt.indicatorViewport.current;
        const nextViewport = resolveCandleViewport(rt.candles.current.length, range, previousViewport);
        rt.indicatorViewport.current = nextViewport;
        if (nextViewport?.revision !== previousViewport?.revision) {
          incrementChartPerformanceCounter("indicator.viewport.windowShifts");
          setIndicatorViewport(nextViewport);
        } else if (nextViewport) {
          incrementChartPerformanceCounter("indicator.viewport.windowRetained");
        }
      }
      setVersion((v) => v + 1);
    });
  // Refs come from the chart runtime and have stable identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { writeTimeScaleWhitespace, readRenderedCandle, scheduleVersionBump };
}

function useMarketSwitchReset(options: UseChartViewportSyncOptions) {
  const { rt, interactiveRef, setCrosshair, setIndicatorViewport, symbol, timeframe } = options;
  useLayoutEffect(() => {
    rt.loadMoreGeneration.current += 1;
    rt.loadMoreInFlight.current = false;
    rt.lastLoadMoreFirstTime.current = null;
    rt.indicatorViewport.current = null;
    rt.visibleLogicalRange.current = null;
    rt.fitted.current = false;
    rt.lastAutoFitLength.current = 0;
    rt.pendingMarketViewportReset.current = true;
    if (rt.bumpRaf.current !== null) {
      cancelAnimationFrame(rt.bumpRaf.current);
      rt.bumpRaf.current = null;
    }
    if (rt.crosshairRaf.current !== null) {
      cancelAnimationFrame(rt.crosshairRaf.current);
      rt.crosshairRaf.current = null;
    }
    rt.pendingCrosshair.current = null;
    if (interactiveRef.current) setCrosshair(null);
    const chart = rt.chart.current;
    if (chart) endPriceScalePan(chart);
    if (rt.autoFitRaf.current !== null) {
      cancelAnimationFrame(rt.autoFitRaf.current);
      rt.autoFitRaf.current = null;
    }
    if (rt.historyPrependViewportRaf.current !== null) {
      cancelAnimationFrame(rt.historyPrependViewportRaf.current);
      rt.historyPrependViewportRaf.current = null;
    }
    if (rt.historyPrefetchTimer.current !== null) {
      window.clearTimeout(rt.historyPrefetchTimer.current);
      rt.historyPrefetchTimer.current = null;
    }
    setIndicatorViewport(null);
  // Refs come from the chart runtime and have stable identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setCrosshair, symbol, timeframe]);
}

function useCandleAndHistoryRefs(options: UseChartViewportSyncOptions) {
  const { rt, candles, onLoadMoreHistory } = options;
  useLayoutEffect(() => {
    rt.candles.current = candles;
  // Refs come from the chart runtime and have stable identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles]);

  useEffect(() => {
    rt.loadMoreHistory.current = onLoadMoreHistory;
  // Refs come from the chart runtime and have stable identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onLoadMoreHistory]);
}

function useMainChartRegistration(options: UseChartViewportSyncOptions) {
  const { rt, ready, registerAsMain, timeframe } = options;
  useLayoutEffect(() => {
    const chart = rt.chart.current;
    if (!ready || !registerAsMain || !chart) return;
    setMainChart(chart);
    setMainChartDefaultViewport(timeScaleDefaults(timeframe));
    return () => {
      if (getMainChart() === chart) setMainChart(null);
    };
  }, [rt.chart, ready, registerAsMain, timeframe]);
}

function useDecorationResizeSync(
  options: UseChartViewportSyncOptions,
  callbacks: ViewportSyncCallbacks,
) {
  const { rt, ready, decorationsVisible } = options;
  const { scheduleVersionBump, writeTimeScaleWhitespace } = callbacks;
  useLayoutEffect(() => {
    const chart = rt.chart.current;
    const container = rt.container.current;
    const candleSeries = rt.candleSeries.current;
    if (!chart || !container || !candleSeries || !ready) return;
    const bounds = container.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const visibleRange = chart.timeScale().getVisibleLogicalRange();
    chart.resize(Math.floor(bounds.width), Math.floor(bounds.height), true);
    const renderedCandles = rt.prevCandles.current.length > 0
      ? rt.prevCandles.current
      : rt.candles.current;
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
  // Refs come from the chart runtime and have stable identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decorationsVisible, ready, scheduleVersionBump, writeTimeScaleWhitespace]);
}

export function useChartViewportSync(options: UseChartViewportSyncOptions) {
  const callbacks = useViewportSyncCallbacks(options);
  useMarketSwitchReset(options);
  useCandleAndHistoryRefs(options);
  useMainChartRegistration(options);
  useDecorationResizeSync(options, callbacks);
  return callbacks;
}
