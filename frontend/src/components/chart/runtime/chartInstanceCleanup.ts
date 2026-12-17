import { removeChartAfterCurrentStack } from "../chartLifecycle";
import { endPriceScalePan } from "../chartPriceScalePan";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";
import type { ChartInstanceOptions } from "./useChartInstance";
import type { ChartInstanceInteractions } from "./chartInstanceInteractions";
import type { ChartInstanceSetup } from "./chartInstanceSetup";

type ChartIndicatorStores = {
  series: ChartRuntimeRefs["indSeries"]["current"];
  structure: ChartRuntimeRefs["indStructure"]["current"];
  style: ChartRuntimeRefs["indStyle"]["current"];
  data: ChartRuntimeRefs["indData"]["current"];
  volumeCeiling: ChartRuntimeRefs["indVolumeCeiling"]["current"];
};

export function cleanupChartInstance(
  runtime: ChartRuntimeRefs,
  options: ChartInstanceOptions,
  setup: ChartInstanceSetup,
  interactions: ChartInstanceInteractions,
  stores: ChartIndicatorStores,
) {
  const {
    chart,
    chartRoot,
    chartInstanceId,
    diagnosticRangesEnabled,
    syncVisibleRanges,
    candleSeries,
    viewportController,
    stopViewportHistory,
    uninstallRenderSync,
    state,
  } = setup;
  const {
    resizeObserver,
    resizeScheduler,
    uninstallInteractionHarness,
    uninstallBenchmarkHarness,
    unsubscribeViewportEvents,
    handlePriceScalePanStart,
    handlePriceScalePanMove,
    handlePriceScalePanEnd,
    handlePriceScalePanBlur,
    handlePriceScalePanVisibilityChange,
    handleCrosshairMove,
  } = interactions;
  state.disposed = true;
  if (state.diagnosticPaintRaf !== null) {
    cancelAnimationFrame(state.diagnosticPaintRaf);
    state.diagnosticPaintRaf = null;
  }
  if (diagnosticRangesEnabled) {
    chart.timeScale().unsubscribeVisibleLogicalRangeChange(syncVisibleRanges);
    candleSeries.unsubscribeDataChanged(syncVisibleRanges);
  }
  resizeObserver.disconnect();
  resizeScheduler.cancel();
  uninstallInteractionHarness();
  uninstallBenchmarkHarness();
  unsubscribeViewportEvents();
  stopViewportHistory();
  uninstallRenderSync();
  setup.container.removeEventListener("pointerdown", handlePriceScalePanStart, true);
  setup.container.removeEventListener("lostpointercapture", handlePriceScalePanEnd, true);
  window.removeEventListener("pointermove", handlePriceScalePanMove, true);
  window.removeEventListener("pointerup", handlePriceScalePanEnd, true);
  window.removeEventListener("pointercancel", handlePriceScalePanEnd, true);
  window.removeEventListener("blur", handlePriceScalePanBlur);
  document.removeEventListener("visibilitychange", handlePriceScalePanVisibilityChange);
  endPriceScalePan(chart);
  chart.unsubscribeCrosshairMove(handleCrosshairMove);
  cancelRuntimeFrame(runtime.bumpRaf);
  cancelRuntimeFrame(runtime.crosshairRaf);
  runtime.pendingCrosshair.current = null;
  cancelRuntimeFrame(runtime.candleAnimationRaf);
  cancelRuntimeFrame(runtime.autoFitRaf);
  cancelRuntimeFrame(runtime.replayViewportInitRaf);
  cancelRuntimeFrame(runtime.historyPrependViewportRaf);
  runtime.chart.current = null;
  if (chartRoot?.getAttribute("data-chart-instance-id") === chartInstanceId) {
    chartRoot.removeAttribute("data-chart-instance-id");
    chartRoot.removeAttribute("data-chart-visible-time-range");
    chartRoot.removeAttribute("data-chart-visible-logical-range");
  }
  runtime.candleSeries.current = null;
  runtime.timeScaleWhitespaceSeries.current = null;
  runtime.timeScaleWhitespaceKey.current = null;
  options.onReady?.(null);
  viewportController.destroy();
  runtime.viewport.current = null;
  stores.series.clear();
  stores.structure.clear();
  stores.style.clear();
  stores.data.clear();
  stores.volumeCeiling.clear();
  options.setReady(false);
  removeChartAfterCurrentStack(chart);
}

function cancelRuntimeFrame(frameRef: { current: number | null }) {
  if (frameRef.current === null) return;
  cancelAnimationFrame(frameRef.current);
  frameRef.current = null;
}
