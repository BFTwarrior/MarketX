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
import {
  ensureNativeTimeGrid,
  resolveNativeVerticalGrid,
} from "../nativeTimeGrid";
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

/**
 * Keeps the chart's *look* in step with settings without ever touching the
 * viewport.
 *
 * Three deliberately separate effects, because they have different triggers and
 * mixing them is what made a drawing-tool click shove the chart sideways:
 *
 * 1. theme / grid / timeframe-dependent time format / persisted settings,
 * 2. the drawing-cursor crosshair visibility (keyed on the tool alone),
 * 3. the locked price-to-bar ratio.
 *
 * None of them writes `timeScale.rightOffset` or any other viewport option; the
 * viewport controller owns that so a re-theme can never snap a fractional
 * logical range onto whole bars.
 */
export function useChartPresentation(
  runtime: ChartRuntimeRefs,
  options: ChartPresentationOptions,
) {
  const { chart: chartRef, candleSeries: candleSeriesRef, appliedTimeframe: appliedTimeframeRef } =
    runtime;
  const {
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
    timeLockActive,
  } = options;
  const mainPriceScaleSide = chartPriceScaleSide(chartSettings.scales.axisPosition);

  // ---- Re-theme / grid toggle / timeframe-aware time format ----
  // `ready` is a dependency on purpose: this is a layout effect, so it runs
  // before the passive chart-creation effect of the same commit. Without it the
  // first pass bails out with no chart and never re-runs, which left persisted
  // chart settings (price-axis side included) unapplied after a reload.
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
        panes: {
          separatorColor: c.border,
          separatorHoverColor: c.crosshair,
          enableResize: true,
        },
      },
      grid: gridOptions(theme, gridVisible),
      rightPriceScale: mainPriceScaleOptions(theme),
      // Never write viewport defaults from an option-refresh effect. The
      // controller applies spacing, offset, realtime alignment, and price
      // autoscale together after the new market series has reconciled.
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
      // Both themes use pixel-uniform custom horizontal/vertical grids and
      // static price labels so density stays consistent across all instruments
      // (crypto, FX, equities) and timeframes.
      chart.priceScale("right").applyOptions({ textColor: "transparent" });
      chart.priceScale("left").applyOptions({ textColor: "transparent" });
      chart.applyOptions({
        grid: {
          horzLines: { visible: false },
          vertLines: { visible: false },
        },
      });
      const axisColors = chartColors(theme);
      const configuredGrid = buildChartSettingsOptions(
        chartSettings,
        theme,
        gridVisible,
      ).chart.grid;
      const priceAxisGrid = resolveNativePriceGrid(
        configuredGrid?.horzLines,
        chartSettings.appearance.horzGridStyle,
      );
      const timeAxisGrid = resolveNativeVerticalGrid(
        {
          visible: configuredGrid?.vertLines?.visible,
          // NativeTimeGrid paints crisp 1px fillRect dots without LWC's 50%
          // strokeInPixel vertical smear, so use the horizontal grid color for
          // uniform luminance on light backgrounds when no custom color is set.
          color: theme === "light" && !chartSettings.appearance.vertGridColor
            ? axisColors.grid
            : configuredGrid?.vertLines?.color,
        },
        chartSettings.appearance.vertGridStyle,
      );
      ensureNativePriceAxis(
        candleSeries,
        () => ({
          labelColor: axisColors.axisText,
          fontSize: chartSettings.appearance.textSize,
          fontFamily: CHART_FONT_FAMILY,
          ...priceAxisGrid,
          showLabels: shouldShowNativePriceAxisLabels(
            theme,
            chartSettings.scales.priceLabelsVisible,
          ),
          showGrid: priceAxisGrid.showGrid,
        }),
        () => precision,
      );
      ensureNativeTimeGrid(
        candleSeries,
        () => timeAxisGrid,
      );
      // Toggling `leftPriceScale.visible` alone leaves the left axis without
      // data sources, so Lightweight Charts paints an empty strip and the price
      // labels vanish. The main series has to move with the axis.
      attachSeriesToPriceScale(candleSeries, mainPriceScaleSide);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    appLanguage,
    chartSettings,
    gridVisible,
    mainPriceScaleSide,
    precision,
    ready,
    registerAsMain,
    theme,
    timeZone,
    timeframe,
  ]);

  // ---- Drawing-cursor crosshair visibility ----
  // Kept apart from the option refresh above: folding `activeDrawingTool` into
  // that effect made every tool click re-run the whole settings adapter, and
  // re-applying `timeScale.rightOffset` there snapped the fractional logical
  // range onto whole bars.
  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (!chart || !ready) return;
    const crosshair = drawingCursorCrosshairOptions(theme, activeDrawingTool);
    chart.applyOptions({
      crosshair: timeLockActive
        ? { ...crosshair, vertLine: { ...crosshair.vertLine, visible: false, labelVisible: false } }
        : crosshair,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDrawingTool, ready, theme, timeLockActive]);

  // ---- Locked price-to-bar ratio ----
  // TradingView keeps the price-per-bar ratio fixed while the time scale zooms.
  // The ratio is captured by the axis menu when the lock is switched on; while
  // it is active every time-scale change re-fits the price axis to that ratio.
  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (!chart || !ready) return;
    if (!chartSettings.scales.lockPriceToBarRatio) return;
    const ratio = chartSettings.scales.lockedPriceToBarRatio;
    const side = mainPriceScaleSide;
    const applyRatio = () => {
      applyPriceToBarRatio(chart, ratio, side);
    };
    applyRatio();
    const timeScale = chart.timeScale();
    timeScale.subscribeVisibleLogicalRangeChange(applyRatio);
    return () => timeScale.unsubscribeVisibleLogicalRangeChange(applyRatio);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    chartSettings.scales.lockPriceToBarRatio,
    chartSettings.scales.lockedPriceToBarRatio,
    mainPriceScaleSide,
    ready,
  ]);
}

/** Crosshair options for the initial chart creation, so the runtime can seed
 *  the very first paint with the same contract the presentation hook maintains. */
export const seedCrosshairOptions = crosshairOptions;
