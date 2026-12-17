import {
  CandlestickSeries,
  LineSeries,
  createChartEx,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { APP_LOCALES } from "@/i18n/localization";
import { ZonedTimeScale } from "../zonedTimeScale";
import { installChartRenderSync } from "../chartRenderSync";
import { installChartViewportController } from "../chartViewportController";
import { installChartViewportHistory } from "../chartViewportHistory";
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
import { applyResponsiveMaxBarSpacing } from "../chartZoomLimits";
import { drawingCursorCrosshairOptions } from "../priceChartModel";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";
import type { ChartInstanceOptions } from "./useChartInstance";

export type ChartInstanceContext = {
  runtime: ChartRuntimeRefs;
  options: ChartInstanceOptions;
  container: HTMLDivElement;
};

export type ChartInstanceState = {
  disposed: boolean;
  diagnosticPaintRaf: number | null;
};

let chartRuntimeInstanceSequence = 0;

function createChartShell(context: ChartInstanceContext, state: ChartInstanceState) {
  const { runtime, options, container } = context;
  const initialBounds = container.getBoundingClientRect();
  const defaultViewport = timeScaleDefaults(options.timeframe);
  if (options.registerAsMain) setMainChartDefaultViewport(defaultViewport);
  runtime.appliedTimeframe.current = options.timeframe;
  const chart = createChartEx<Time, ZonedTimeScale>(container, new ZonedTimeScale(options.timeZone), {
    autoSize: false,
    width: Math.max(1, Math.floor(initialBounds.width)),
    height: Math.max(1, Math.floor(initialBounds.height)),
    layout: {
      ...layoutOptions(options.theme),
      panes: {
        separatorColor: chartColors(options.theme).border,
        separatorHoverColor: chartColors(options.theme).crosshair,
        enableResize: true,
      },
    },
    grid: gridOptions(options.theme, options.gridVisible),
    rightPriceScale: mainPriceScaleOptions(options.theme),
    leftPriceScale: { visible: false },
    timeScale: timeScaleOptions(options.theme, options.timeframe, options.timeZone, options.appLanguage),
    localization: {
      locale: APP_LOCALES[options.appLanguage],
      dateFormat: "dd MMM 'yy",
      timeFormatter: makeTimeFormatter(options.timeframe, options.timeZone, options.appLanguage),
    },
    crosshair: drawingCursorCrosshairOptions(options.theme, options.activeDrawingTool),
    handleScroll: {
      mouseWheel: options.localGestures,
      pressedMouseMove: options.localGestures,
      horzTouchDrag: options.localGestures,
      vertTouchDrag: options.localGestures,
    },
    handleScale: {
      mouseWheel: options.localGestures,
      pinch: options.localGestures,
      axisPressedMouseMove: {
        time: options.localGestures,
        price: false,
      },
      axisDoubleClickReset: options.localGestures,
    },
    kineticScroll: {
      mouse: false,
      touch: true,
    },
  });
  const chartRoot = container.parentElement;
  const chartInstanceId = `chart-runtime-${++chartRuntimeInstanceSequence}`;
  chartRoot?.setAttribute("data-chart-instance-id", chartInstanceId);
  const diagnosticRangesEnabled = process.env.NODE_ENV !== "production";
  const syncVisibleRanges = () => {
    if (!diagnosticRangesEnabled || state.disposed || !chartRoot) return;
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
  return { chart, chartRoot, chartInstanceId, diagnosticRangesEnabled, syncVisibleRanges };
}

function installChartCore(context: ChartInstanceContext, shell: ReturnType<typeof createChartShell>, state: ChartInstanceState) {
  const { runtime, options, container } = context;
  const { chart } = shell;
  applyResponsiveMaxBarSpacing(chart);
  const candleSeries = chart.addSeries(CandlestickSeries, candlestickOptions(options.theme, options.precision));
  if (shell.diagnosticRangesEnabled) {
    chart.timeScale().subscribeVisibleLogicalRangeChange(shell.syncVisibleRanges);
    candleSeries.subscribeDataChanged(shell.syncVisibleRanges);
    shell.syncVisibleRanges();
    state.diagnosticPaintRaf = requestAnimationFrame(shell.syncVisibleRanges);
  }
  const uninstallRenderSync = installChartRenderSync(chart, candleSeries);
  const timeScaleWhitespaceSeries = chart.addSeries(LineSeries, {
    lineVisible: false,
    lastValueVisible: false,
    priceLineVisible: false,
    crosshairMarkerVisible: false,
    autoscaleInfoProvider: () => null,
  });
  runtime.timeScaleWhitespaceSeries.current = timeScaleWhitespaceSeries;
  runtime.timeScaleWhitespaceKey.current = null;
  runtime.chart.current = chart;
  const viewportController = installChartViewportController(chart);
  const stopViewportHistory = options.localGestures
    ? installChartViewportHistory(
        chart,
        container,
        viewportController,
        () => runtime.activeMarketSeriesKey.current,
        () => runtime.candles.current.at(-1)?.time as UTCTimestamp | undefined,
        options.scheduleVersionBump,
      )
    : () => undefined;
  runtime.viewport.current = viewportController;
  runtime.candleSeries.current = candleSeries;
  options.setReady(true);
  options.onReady?.(chart);
  return { candleSeries, timeScaleWhitespaceSeries, viewportController, stopViewportHistory, uninstallRenderSync };
}

export function setupChartInstance(context: ChartInstanceContext) {
  const state: ChartInstanceState = { disposed: false, diagnosticPaintRaf: null };
  const shell = createChartShell(context, state);
  const core = installChartCore(context, shell, state);
  return { ...shell, ...core, state, container: context.container };
}

export type ChartInstanceSetup = ReturnType<typeof setupChartInstance>;
