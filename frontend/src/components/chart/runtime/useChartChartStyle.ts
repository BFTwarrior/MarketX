"use client";

import { useLayoutEffect, useRef, type MutableRefObject } from "react";
import type { IChartApi } from "lightweight-charts";
import type { Candle } from "@/types";
import type { ChartChartStyle } from "@/store/chartSettingsModel";
import { runStyleDataEffect } from "./runStyleDataEffect";
import { writeStyleSeriesData } from "./writeStyleSeriesData";
import { clearOverlayWhenCandlesEmpty } from "./clearEmptyOverlay";
import { heikinAshi, toGradientLine } from "./chartStyleTransforms";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";
import {
  createChartStyleSeries,
  type ChartStyleSeries,
  type PriceChartStyleDeps as ChartStyleDeps,
} from "./chartStyleSeriesFactory";
export type { PriceChartStyleDeps } from "./chartStyleSeriesFactory";

const STYLE_LINE_GRADIENT_LOW = "#00bce5";
const STYLE_LINE_GRADIENT_HIGH = "#d500f9";
const OVERLAY_STYLES: ReadonlySet<ChartChartStyle> = new Set([
  "bars",
  "heikinAshi",
  "line",
  "lineWithMarkers",
  "stepLine",
  "area",
  "hlcArea",
  "baseline",
  "columns",
  "highLow",
  "range",
  "lineBreak",
  "renko",
  "kagi",
  "pointAndFigure",
]);

type OverlaySeriesRefs = {
  series: MutableRefObject<ChartStyleSeries | null>;
  seriesChart: MutableRefObject<IChartApi | null>;
  seriesKey: MutableRefObject<string | null>;
  dataSig: MutableRefObject<string | null>;
  baselineUnsub: MutableRefObject<(() => void) | null>;
  baselineApply: MutableRefObject<(() => void) | null>;
  candlesForBase: MutableRefObject<Candle[]>;
  sourceTime: MutableRefObject<Map<number, number>>;
};

function useChartStyleOverlayDataEffect(
  deps: ChartStyleDeps,
  isOverlay: boolean,
  chartRef: ChartRuntimeRefs["chart"],
  candleSeriesRef: ChartRuntimeRefs["candleSeries"],
  refs: OverlaySeriesRefs,
) {
  useLayoutEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    if (!deps.ready || !chart || !candleSeries) return;

    // Main-series paint options are owned by the presentation layer, the single writer.
    // This hook only manages the overlay series.
    const series = syncOverlaySeries(chart, deps, isOverlay, refs);
    if (!series || !isOverlay) {
      if (!isOverlay) refs.sourceTime.current.clear();
      return;
    }
    if (clearOverlayWhenCandlesEmpty(series, deps.candles.length)) {
      refs.sourceTime.current.clear();
      refs.dataSig.current = null;
      return;
    }
    runStyleDataEffect({
      candles: deps.candles,
      candlesForBaseRef: refs.candlesForBase,
      baselineApply: refs.baselineApply.current,
      dataSigRef: refs.dataSig,
      sourceTimeRef: refs.sourceTime,
      write: (sourceTime) => writeStyleSeriesData({
        chart,
        series,
        style: deps.style,
        candles: deps.candles,
        upColor: deps.upColor,
        downColor: deps.downColor,
        rangeSize: deps.rangeSize,
        sourceTime,
      }),
    });
  }, [
    deps.ready,
    deps.candles,
    deps.style,
    deps.theme,
    deps.upColor,
    deps.downColor,
    deps.lineColor,
    deps.lineOpacity,
    deps.rangeSize,
    isOverlay,
    chartRef,
    candleSeriesRef,
    refs.sourceTime,
    deps,
  ]);
}

function useChartStyleGradientEffect(
  deps: ChartStyleDeps,
  chartRef: ChartRuntimeRefs["chart"],
  refs: OverlaySeriesRefs,
) {
  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (!deps.ready || deps.style !== "line" || !chart) return;
    const applyGradient = () => {
      const series = refs.series.current;
      if (!series || refs.seriesChart.current !== chart) return;
      const range = chart.timeScale().getVisibleLogicalRange();
      if (!range) return;
      series.setData(toGradientLine(
        deps.candles,
        range.from,
        range.to,
        STYLE_LINE_GRADIENT_LOW,
        STYLE_LINE_GRADIENT_HIGH,
      ));
    };
    applyGradient();
    chart.timeScale().subscribeVisibleLogicalRangeChange(applyGradient);
    return () => chart.timeScale().unsubscribeVisibleLogicalRangeChange(applyGradient);
  }, [deps.ready, deps.style, deps.candles, deps.theme, chartRef]);
}

function useChartStyleCleanupEffect(refs: OverlaySeriesRefs) {
  useLayoutEffect(() => {
    return () => {
      const chart = refs.seriesChart.current;
      if (chart && refs.series.current) {
        chart.removeSeries(refs.series.current);
      }
      refs.series.current = null;
      refs.seriesChart.current = null;
      refs.seriesKey.current = null;
      refs.dataSig.current = null;
      if (refs.baselineUnsub.current) {
        refs.baselineUnsub.current();
        refs.baselineUnsub.current = null;
      }
      refs.baselineApply.current = null;
    };
  }, []);
}

function syncOverlaySeries(
  chart: IChartApi,
  deps: ChartStyleDeps,
  isOverlay: boolean,
  refs: OverlaySeriesRefs,
): ChartStyleSeries | null {
  const wantKey = isOverlay
    ? `${deps.style}:${deps.upColor}:${deps.downColor}:${deps.lineColor}`
    : null;
  const stale = refs.seriesChart.current !== chart;
  if (wantKey !== refs.seriesKey.current || stale) {
    refs.sourceTime.current.clear();
    if (refs.series.current && !stale) {
      chart.removeSeries(refs.series.current);
    }
    refs.series.current = null;
    refs.seriesChart.current = chart;
    refs.seriesKey.current = wantKey;
    refs.dataSig.current = null;
    if (refs.baselineUnsub.current) {
      refs.baselineUnsub.current();
      refs.baselineUnsub.current = null;
    }
    refs.baselineApply.current = null;
    if (wantKey) {
      refs.series.current = createChartStyleSeries(
        chart,
        deps,
        deps.candles[0]?.close ?? 0,
        {
          candlesForBase: refs.candlesForBase,
          setUnsubscribe: (unsubscribe) => { refs.baselineUnsub.current = unsubscribe; },
          setApplyBase: (applyBase) => { refs.baselineApply.current = applyBase; },
        },
      );
    }
  }
  return refs.series.current;
}

export function useChartChartStyle(rt: ChartRuntimeRefs, deps: ChartStyleDeps): void {
  const seriesRef = useRef<ChartStyleSeries | null>(null);
  const seriesChartRef = useRef<IChartApi | null>(null);
  const seriesKeyRef = useRef<string | null>(null);
  const dataSigRef = useRef<string | null>(null);
  const baselineUnsubRef = useRef<(() => void) | null>(null);
  const baselineApplyRef = useRef<(() => void) | null>(null);
  const candlesForBaseRef = useRef<Candle[]>([]);
  const isOverlay = OVERLAY_STYLES.has(deps.style);
  const refs: OverlaySeriesRefs = {
    series: seriesRef,
    seriesChart: seriesChartRef,
    seriesKey: seriesKeyRef,
    dataSig: dataSigRef,
    baselineUnsub: baselineUnsubRef,
    baselineApply: baselineApplyRef,
    candlesForBase: candlesForBaseRef,
    sourceTime: rt.chartStyleSourceTimeByTime,
  };

  useChartStyleOverlayDataEffect(deps, isOverlay, rt.chart, rt.candleSeries, refs);
  useChartStyleGradientEffect(deps, rt.chart, refs);
  useChartStyleCleanupEffect(refs);
}
