import type { IChartApi } from "lightweight-charts";
import type { Candle } from "@/types";
import { invalidateIndicatorHistoryContext } from "@/services/indicatorRuntimeCache";
import { installChartBenchmarkHarness } from "@/services/chartBenchmarkHarness";
import { installChartInteractionTestHarness } from "../chartInteractionTestHarness";
import { subscribeChartViewportEvents } from "../chartViewportEvents";
import { createResizeScheduler } from "../chartResizeScheduler";
import { applyResponsiveMaxBarSpacing } from "../chartZoomLimits";
import {
  beginPriceScalePan,
  continuePriceScalePan,
  endPriceScalePan,
} from "../chartPriceScalePan";
import { crosshairTimeToTimestamp } from "../crosshairSynchronization";
import type { ChartInstanceContext, ChartInstanceSetup } from "./chartInstanceSetup";

export type ChartInstanceInteractions = {
  resizeScheduler: ReturnType<typeof createResizeScheduler>;
  unsubscribeViewportEvents: () => void;
  handlePriceScalePanStart: (event: PointerEvent) => void;
  handlePriceScalePanMove: (event: PointerEvent) => void;
  handlePriceScalePanEnd: (event: PointerEvent) => void;
  handlePriceScalePanBlur: () => void;
  handlePriceScalePanVisibilityChange: () => void;
  uninstallBenchmarkHarness: () => void;
  uninstallInteractionHarness: () => void;
  handleCrosshairMove: Parameters<IChartApi["subscribeCrosshairMove"]>[0];
  resizeObserver: ResizeObserver;
};

type PriceScalePanHandlers = Pick<
  ChartInstanceInteractions,
  | "handlePriceScalePanStart"
  | "handlePriceScalePanMove"
  | "handlePriceScalePanEnd"
  | "handlePriceScalePanBlur"
  | "handlePriceScalePanVisibilityChange"
>;

function installPriceScalePanEvents(
  context: ChartInstanceContext,
  setup: ChartInstanceSetup,
): PriceScalePanHandlers {
  const { options, container } = context;
  const { chart } = setup;
  const handlePriceScalePanStart = (event: PointerEvent) => {
    if (options.localGestures) beginPriceScalePan(chart, event);
  };
  const handlePriceScalePanMove = (event: PointerEvent) => {
    if (options.localGestures && continuePriceScalePan(chart, event) !== null) {
      options.scheduleVersionBump();
    }
  };
  const handlePriceScalePanEnd = (event: PointerEvent) => {
    if (options.localGestures) endPriceScalePan(chart, event);
  };
  const handlePriceScalePanBlur = () => endPriceScalePan(chart);
  const handlePriceScalePanVisibilityChange = () => {
    if (document.visibilityState !== "visible") endPriceScalePan(chart);
  };
  container.addEventListener("pointerdown", handlePriceScalePanStart, true);
  window.addEventListener("pointermove", handlePriceScalePanMove, true);
  window.addEventListener("pointerup", handlePriceScalePanEnd, true);
  window.addEventListener("pointercancel", handlePriceScalePanEnd, true);
  container.addEventListener("lostpointercapture", handlePriceScalePanEnd, true);
  window.addEventListener("blur", handlePriceScalePanBlur);
  document.addEventListener("visibilitychange", handlePriceScalePanVisibilityChange);
  return {
    handlePriceScalePanStart,
    handlePriceScalePanMove,
    handlePriceScalePanEnd,
    handlePriceScalePanBlur,
    handlePriceScalePanVisibilityChange,
  };
}

function installChartTestHarnesses(context: ChartInstanceContext, setup: ChartInstanceSetup) {
  const { runtime, options } = context;
  const { chart, viewportController } = setup;
  const uninstallBenchmarkHarness = options.interactive
    ? installChartBenchmarkHarness(chart, () => runtime.candles.current.length)
    : () => undefined;
  const uninstallInteractionHarness = options.interactive
    ? installChartInteractionTestHarness({
        chart,
        viewport: viewportController,
        candleCount: () => runtime.candles.current.length,
        firstCandleTime: () => runtime.candles.current[0]?.time ?? null,
        lastCrosshairTime: () => runtime.lastCrosshairTime.current,
        invalidateIndicatorHistory: () => {
          const indicatorContext = runtime.indicatorRuntimeContext.current;
          if (indicatorContext.symbol && indicatorContext.timeframe) {
            invalidateIndicatorHistoryContext(indicatorContext.symbol, indicatorContext.timeframe);
          }
        },
      })
    : () => undefined;
  return { uninstallBenchmarkHarness, uninstallInteractionHarness };
}

function createCrosshairMoveHandler(
  context: ChartInstanceContext,
  setup: ChartInstanceSetup,
): Parameters<IChartApi["subscribeCrosshairMove"]>[0] {
  const { runtime, options } = context;
  const { chart, candleSeries, state } = setup;
  return (param) => {
    if (state.disposed) return;
    const axisTimestamp = crosshairTimeToTimestamp(param.time);
    const mappedSourceTime = axisTimestamp == null
      ? undefined
      : runtime.chartStyleSourceTimeByTime.current.get(axisTimestamp);
    const timestamp = mappedSourceTime ?? axisTimestamp;
    runtime.lastCrosshairTime.current = timestamp;
    const value = timestamp == null
      ? null
      : (() => {
          const data = param.seriesData.get(candleSeries) as Candle | undefined;
          const sourceCandle = runtime.candleByTime.current.get(timestamp);
          const candle = mappedSourceTime !== undefined
            ? sourceCandle ?? null
            : data
              ? {
                  ...(sourceCandle ?? data),
                  ...data,
                  volume: sourceCandle?.volume ?? 0,
                }
              : null;
          return { time: timestamp, candle };
        })();
    runtime.pendingCrosshair.current = { value, sourceActive: options.isInteractive() };
    if (runtime.crosshairRaf.current !== null) return;
    const frame = requestAnimationFrame(() => {
      if (runtime.crosshairRaf.current !== frame) return;
      runtime.crosshairRaf.current = null;
      const pending = runtime.pendingCrosshair.current;
      runtime.pendingCrosshair.current = null;
      if (pending?.sourceActive && options.isInteractive()) options.setCrosshair(pending.value);
    });
    runtime.crosshairRaf.current = frame;
  };
}

function observeChartResize(
  context: ChartInstanceContext,
  setup: ChartInstanceSetup,
  resizeScheduler: ReturnType<typeof createResizeScheduler>,
) {
  const { runtime, container } = context;
  const { chart, state } = setup;
  const resizeObserver = new ResizeObserver((entries) => {
    if (state.disposed || runtime.chart.current !== chart) return;
    const bounds = entries[0]?.contentRect;
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return;
    resizeScheduler.schedule(Math.floor(bounds.width), Math.floor(bounds.height));
  });
  return resizeObserver;
}

export function installChartInstanceInteractions(
  context: ChartInstanceContext,
  setup: ChartInstanceSetup,
): ChartInstanceInteractions {
  const { runtime, options, container } = context;
  const { chart, viewportController, state } = setup;
  const resizeScheduler = createResizeScheduler((width, height) => {
    if (state.disposed || runtime.chart.current !== chart) return;
    chart.resize(width, height, true);
    applyResponsiveMaxBarSpacing(chart);
    options.scheduleVersionBump();
  });
  const unsubscribeViewportEvents = subscribeChartViewportEvents(chart, (source) => {
    if (state.disposed) return;
    if (source === "input") viewportController.beginUserInteraction();
    options.scheduleVersionBump();
  });
  const panHandlers = installPriceScalePanEvents(context, setup);
  const harnesses = installChartTestHarnesses(context, setup);
  const handleCrosshairMove = createCrosshairMoveHandler(context, setup);
  const resizeObserver = observeChartResize(context, setup, resizeScheduler);
  chart.subscribeCrosshairMove(handleCrosshairMove);
  resizeObserver.observe(container);
  return {
    resizeScheduler,
    unsubscribeViewportEvents,
    ...panHandlers,
    ...harnesses,
    handleCrosshairMove,
    resizeObserver,
  };
}
