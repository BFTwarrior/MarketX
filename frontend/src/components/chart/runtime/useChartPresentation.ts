"use client";

import { useLayoutEffect } from "react";
import type { Timeframe } from "@/types";
import type { AppLanguage } from "@/i18n/localization";
import { APP_LOCALES } from "@/i18n/localization";
import type { ChartSettings } from "@/store/chartSettingsModel";
import { CHART_FONT_FAMILY } from "../chartVisualProfile";
import { chartColors, makeTimeFormatter } from "../chartTheme";
import {
  applyChartSettingsToChart,
  buildChartSettingsOptions,
} from "../settings/chartSettingsOptions";
import {
  attachSeriesToPriceScale,
  chartPriceScale,
  chartPriceScaleSide,
} from "../chartPriceScaleSide";
import { applyPriceToBarRatio } from "../chartPriceRatioLock";
import { setMainChartDefaultViewport } from "../chartRegistry";
import {
  candlestickOptions,
  gridOptions,
  layoutOptions,
  mainPriceScaleOptions,
  timeScaleDefaults,
  timeScaleRuntimeOptions,
  crosshairOptions,
} from "../chartVisualProfile";
import { drawingCursorCrosshairOptions } from "../priceChartModel";
import {
  ensureNativePriceAxis,
  resolveNativePriceGrid,
  shouldShowNativePriceAxisLabels,
} from "../nativePriceAxis";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";

export type ChartPresentationOptions = {
  theme: "light" | "dark";
  gridVisible: boolean;
  chartSettings: ChartSettings;
  precision: number;
  ready: boolean;
  registerAsMain: boolean;
  timeZone?: string;
  timeframe: Timeframe;
  appLanguage: AppLanguage;
  activeDrawingTool: Parameters<typeof drawingCursorCrosshairOptions>[1];
  timeLockActive: boolean;
};

function usePresentationSettingsEffect(
  runtime: ChartRuntimeRefs,
  options: ChartPresentationOptions,
  mainPriceScaleSide: "left" | "right",
) {
  const { chart: chartRef, candleSeries: candleSeriesRef, appliedTimeframe: appliedTimeframeRef } = runtime;
  const { theme, gridVisible, chartSettings, precision, ready, registerAsMain, timeZone, timeframe, appLanguage } = options;
  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const c = chartColors(theme);
    const timeframeChanged = appliedTimeframeRef.current !== timeframe;
    const defaultViewport = timeScaleDefaults(timeframe);
    if (timeframeChanged) {
      if (registerAsMain) setMainChartDefaultViewport(defaultViewport);
      appliedTimeframeRef.current = timeframe;
    }
    chart.applyOptions({
      layout: {
        ...layoutOptions(theme),
        panes: { separatorColor: c.border, separatorHoverColor: c.crosshair, enableResize: true },
      },
      grid: gridOptions(theme, gridVisible),
      rightPriceScale: mainPriceScaleOptions(theme),
      timeScale: timeScaleRuntimeOptions(theme, timeZone, appLanguage),
      localization: {
        locale: APP_LOCALES[appLanguage],
        timeFormatter: makeTimeFormatter(timeframe, timeZone, appLanguage),
      },
    });
    candleSeriesRef.current?.applyOptions(candlestickOptions(theme, precision));
    const candleSeries = candleSeriesRef.current;
    if (candleSeries) {
      applyChartSettingsToChart(chart, candleSeries, chartSettings, theme, gridVisible);
      chart.priceScale("right").applyOptions({ textColor: "transparent" });
      chart.priceScale("left").applyOptions({ textColor: "transparent" });
      chart.applyOptions({ grid: { horzLines: { visible: false } } });
      const axisColors = chartColors(theme);
      const configured = buildChartSettingsOptions(chartSettings, theme, gridVisible).chart;
      const priceAxisGrid = resolveNativePriceGrid(
        configured.grid?.horzLines,
        chartSettings.appearance.horzGridStyle,
      );
      ensureNativePriceAxis(
        candleSeries,
        () => ({
          labelColor: configured.layout?.textColor ?? axisColors.axisText,
          side: mainPriceScaleSide,
          fontSize: chartSettings.appearance.textSize,
          fontFamily: CHART_FONT_FAMILY,
          ...priceAxisGrid,
          showLabels: shouldShowNativePriceAxisLabels(theme, chartSettings.scales.priceLabelsVisible),
          showGrid: priceAxisGrid.showGrid,
        }),
        () => precision,
      );
      attachSeriesToPriceScale(candleSeries, mainPriceScaleSide);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appLanguage, chartSettings, gridVisible, mainPriceScaleSide, precision, ready, registerAsMain, theme, timeZone, timeframe]);
}

function useDrawingCursorCrosshairEffect(runtime: ChartRuntimeRefs, options: ChartPresentationOptions) {
  const { chart: chartRef } = runtime;
  const { activeDrawingTool, ready, theme, timeLockActive } = options;
  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (!chart || !ready) return;
    const crosshair = drawingCursorCrosshairOptions(theme, activeDrawingTool);
    chart.applyOptions({
      crosshair: {
        vertLine: { visible: !timeLockActive && crosshair.vertLine.visible, labelVisible: !timeLockActive },
        horzLine: { visible: crosshair.horzLine.visible },
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDrawingTool, ready, theme, timeLockActive]);
}

function useLockedPriceToBarRatioEffect(
  runtime: ChartRuntimeRefs,
  options: ChartPresentationOptions,
  mainPriceScaleSide: "left" | "right",
) {
  const { chart: chartRef } = runtime;
  const { chartSettings, ready } = options;
  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (!chart || !ready || !chartSettings.scales.lockPriceToBarRatio) return;
    const ratio = chartSettings.scales.lockedPriceToBarRatio;
    const side = mainPriceScaleSide;
    const applyRatio = () => applyPriceToBarRatio(chart, ratio, side);
    applyRatio();
    const timeScale = chart.timeScale();
    timeScale.subscribeVisibleLogicalRangeChange(applyRatio);
    return () => {
      timeScale.unsubscribeVisibleLogicalRangeChange(applyRatio);
      if (chartRef.current === chart) chartPriceScale(chart, side)?.setAutoScale(true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartSettings.scales.lockPriceToBarRatio, chartSettings.scales.lockedPriceToBarRatio, mainPriceScaleSide, ready]);
}

export function useChartPresentation(runtime: ChartRuntimeRefs, options: ChartPresentationOptions) {
  const mainPriceScaleSide = chartPriceScaleSide(options.chartSettings.scales.axisPosition);
  usePresentationSettingsEffect(runtime, options, mainPriceScaleSide);
  useDrawingCursorCrosshairEffect(runtime, options);
  useLockedPriceToBarRatioEffect(runtime, options, mainPriceScaleSide);
}

/** Crosshair options for the initial chart creation, so the runtime can seed
 *  the very first paint with the same contract the presentation hook maintains. */
export const seedCrosshairOptions = crosshairOptions;
