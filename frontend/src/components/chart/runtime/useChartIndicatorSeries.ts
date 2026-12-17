"use client";

import { useLayoutEffect } from "react";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";
import type { ChartIndicatorsOptions } from "./useChartIndicators";
import type { ChartIndicatorResults } from "./useChartIndicatorResults";
import {
  prepareIndicatorSeriesEntry,
  reconcileIndicatorPanes,
  removeInactiveIndicatorSeries,
} from "./chartIndicatorSeriesLifecycle";
import { updateIndicatorResultSeries } from "./chartIndicatorSeriesWrites";

export function useChartIndicatorSeries(
  runtime: ChartRuntimeRefs,
  options: ChartIndicatorsOptions,
  results: ChartIndicatorResults,
) {
  const { chart: chartRef } = runtime;
  const {
    ready,
    theme,
    chartSettings,
    candles,
    mainPriceScaleSide,
    indicatorViewport,
    derivedDataEnabled,
    indicatorRuntimeContext,
    setVersion,
  } = options;
  const { chartIndicatorResults, paneIndicators, paneLayoutSignature } = results;

  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (!chart || !ready) return;
    reconcileIndicatorPanes(
      chart,
      runtime,
      paneLayoutSignature,
      paneIndicators,
      theme,
      setVersion,
    );
    const activeIds = new Set(chartIndicatorResults.map((item) => item.cfg.id));
    removeInactiveIndicatorSeries(chart, runtime, activeIds);
    for (const entry of chartIndicatorResults) {
      const state = prepareIndicatorSeriesEntry(
        chart,
        runtime,
        entry,
        paneIndicators,
        chartSettings,
        mainPriceScaleSide,
      );
      updateIndicatorResultSeries(chart, entry, state, options, runtime);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    candles,
    indicatorViewport,
    chartIndicatorResults,
    chartSettings.scales.indicatorNamesVisible,
    chartSettings.scales.indicatorValuesVisible,
    mainPriceScaleSide,
    indicatorRuntimeContext.replayCutoff,
    derivedDataEnabled,
    paneLayoutSignature,
    paneIndicators,
    ready,
    theme,
  ]);
}
