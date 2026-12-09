"use client";

import { useEffect } from "react";
import {
  LineSeries,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { getHistoricalDataService } from "@/services/market-data/HistoricalDataService";
import type { ComparisonSymbol } from "@/store/comparisonStore";
import type { Candle, Timeframe } from "@/types";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";

function percentageSeries(candles: Candle[]) {
  const base = candles.find(
    (candle) => Number.isFinite(candle.close) && candle.close !== 0,
  )?.close;
  if (base == null || base === 0) return [];
  return candles
    .filter((candle) => Number.isFinite(candle.close))
    .map((candle) => ({
      time: candle.time as UTCTimestamp,
      value: ((candle.close - base) / base) * 100,
    }));
}

function visiblePercentageRange(series: ISeriesApi<"Line">) {
  const values = series.data().flatMap((point) => (
    "value" in point ? [point.value] : []
  ));
  if (values.length === 0) return null;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const padding = Math.max(0.25, (high - low) * 0.08);
  return {
    priceRange: {
      minValue: low - padding,
      maxValue: high + padding,
    },
  };
}

/**
 * Keep comparison series independent from the main candle and indicator stores.
 * Each selection owns one line series, and switching the active chart symbol
 * reloads against that chart's timeframe.
 */
export function useChartComparisons(
  runtime: Pick<ChartRuntimeRefs, "chart" | "activeMarketSeriesKey">,
  {
    ready,
    comparisons,
    symbol,
    timeframe,
  }: {
    ready: boolean;
    comparisons: ComparisonSymbol[];
    symbol: string;
    timeframe: Timeframe;
  },
) {
  useEffect(() => {
    const chart = runtime.chart.current;
    if (!ready || !chart) return;
    const activeKey = runtime.activeMarketSeriesKey.current;
    const chartApi = chart;
    let disposed = false;
    const seriesApis: ISeriesApi<"Line">[] = [];
    chartApi.applyOptions({
      overlayPriceScales: {
        borderVisible: false,
        scaleMargins: { top: 0.08, bottom: 0.08 },
      },
    });
    const controllers = comparisons.map((comparison) => {
      const controller = new AbortController();
      const series = chartApi.addSeries(LineSeries, {
        color: comparison.color,
        lineWidth: 2,
        priceScaleId: "comparison",
        lastValueVisible: false,
        priceLineVisible: false,
        crosshairMarkerVisible: false,
      });
      seriesApis.push(series);
      void loadComparisonSeries({
        series,
        comparison,
        symbol,
        timeframe,
        signal: controller.signal,
        isCurrent: () =>
          !disposed && runtime.activeMarketSeriesKey.current === activeKey,
      });
      return controller;
    });
    return () => {
      disposed = true;
      controllers.forEach((controller) => controller.abort());
      for (const series of seriesApis) {
        try {
          chartApi.removeSeries(series);
        } catch {
          // The chart may already be disposed during pane teardown.
        }
      }
    };
  }, [
    comparisons,
    ready,
    runtime.activeMarketSeriesKey,
    runtime.chart,
    symbol,
    timeframe,
  ]);
}

async function loadComparisonSeries({
  series,
  comparison,
  symbol,
  timeframe,
  signal,
  isCurrent,
}: {
  series: ISeriesApi<"Line">;
  comparison: ComparisonSymbol;
  symbol: string;
  timeframe: Timeframe;
  signal: AbortSignal;
  isCurrent: () => boolean;
}) {
  try {
    const candles = await getHistoricalDataService().loadHistory({
      symbol: comparison.symbol,
      timeframe,
      limit: 1500,
    }, { signal });
    if (!isCurrent()) return;
    series.setData(percentageSeries(candles));
    series.applyOptions({ autoscaleInfoProvider: visiblePercentageRange });
  } catch {
    if (isCurrent()) series.setData([]);
  }
}
