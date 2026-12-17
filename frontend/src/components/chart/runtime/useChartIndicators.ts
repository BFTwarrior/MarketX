"use client";

import type { Candle, IndicatorConfig } from "@/types";
import type { ChartSettings } from "@/store/chartSettingsModel";
import type { IndicatorRuntimeContext } from "@/services/indicatorRuntimePolicy";
import type { CandleViewport } from "@/services/candleViewport";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";
import { useChartIndicatorResults } from "./useChartIndicatorResults";
import { useChartIndicatorSeries } from "./useChartIndicatorSeries";

export type ChartIndicatorsOptions = {
  ready: boolean;
  theme: "light" | "dark";
  chartSettings: ChartSettings;
  indicators: IndicatorConfig[];
  candles: Candle[];
  indicatorRuntimeContext: IndicatorRuntimeContext;
  mainPriceScaleSide: "left" | "right";
  indicatorViewport: CandleViewport | null;
  derivedDataEnabled: boolean;
  crosshairTime?: number | null;
  symbolPrecision?: number;
  setVersion: (updater: (value: number) => number) => void;
};

/**
 * Keeps indicator selection, result projection, and series updates in one hook
 * while delegating each part to a focused hook.
 */
export function useChartIndicators(
  runtime: ChartRuntimeRefs,
  options: ChartIndicatorsOptions,
) {
  const results = useChartIndicatorResults(options);
  useChartIndicatorSeries(runtime, options, results);
  return results;
}
