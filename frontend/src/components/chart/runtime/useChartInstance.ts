"use client";

import { useEffect, useLayoutEffect } from "react";
import type { IChartApi } from "lightweight-charts";
import type { Timeframe, Candle } from "@/types";
import type { AppLanguage } from "@/i18n/localization";
import { ZonedTimeScale } from "../zonedTimeScale";
import { drawingCursorCrosshairOptions } from "../priceChartModel";
import { setupChartInstance } from "./chartInstanceSetup";
import { installChartInstanceInteractions } from "./chartInstanceInteractions";
import { cleanupChartInstance } from "./chartInstanceCleanup";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";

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

export function useChartInstance(runtime: ChartRuntimeRefs, options: ChartInstanceOptions) {
  const { chart: chartRef } = runtime;
  const { timeZone } = options;
  useLayoutEffect(() => {
    const chart = chartRef.current;
    const scale = chart?.horzBehaviour();
    if (chart && scale instanceof ZonedTimeScale) scale.setZone(timeZone, chart);
  }, [chartRef, timeZone]);

  useEffect(() => {
    const container = runtime.container.current;
    if (!container) return;
    const setup = setupChartInstance({ runtime, options, container });
    const interactions = installChartInstanceInteractions({ runtime, options, container }, setup);
    const stores = {
      series: runtime.indSeries.current,
      structure: runtime.indStructure.current,
      style: runtime.indStyle.current,
      data: runtime.indData.current,
      volumeCeiling: runtime.indVolumeCeiling.current,
    };
    return () => cleanupChartInstance(runtime, options, setup, interactions, stores);
  // The chart instance intentionally captures values on mount. Presentation
  // and data hooks apply subsequent changes without recreating this instance.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
