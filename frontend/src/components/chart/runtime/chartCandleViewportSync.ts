import type { ChartRuntimeRefs } from "./chartRuntimeRefs";
import type { PriceChartCandleDeps } from "./usePriceChartCandles";
import type { CandleRefs, CandleWindowState } from "./chartCandleDataSync";
import { decideAutoFitCandleWindow } from "../chartAutoFitPolicy";
import {
  initializeReplaySessionViewport,
  keepLatestBarInView,
} from "../priceChartModel";
import { shouldInitializeReplayViewport, shouldRealignReplayViewport } from "../replayViewport";
import { timeScaleDefaults } from "../chartVisualProfile";

function resetToCurrentMarket(
  runtime: ChartRuntimeRefs,
  refs: CandleRefs,
  deps: PriceChartCandleDeps,
  state: CandleWindowState,
) {
  refs.pendingMarketViewportReset.current = false;
  refs.lastAutoFitLength.current = deps.candles.length;
  refs.fitted.current = true;
  const viewport = runtime.viewport.current;
  if (!state.dataWindowReset || !viewport) {
    viewport?.reset(timeScaleDefaults(deps.timeframe), "market-change");
    return;
  }
  if (refs.autoFitRaf.current !== null) cancelAnimationFrame(refs.autoFitRaf.current);
  const expectedMarketSeriesKey = deps.marketSeriesKey;
  const expectedViewportRevision = viewport.snapshot().revision;
  const frame = requestAnimationFrame(() => {
    if (refs.autoFitRaf.current !== frame) return;
    refs.autoFitRaf.current = null;
    if (
      runtime.viewport.current !== viewport ||
      runtime.activeMarketSeriesKey.current !== expectedMarketSeriesKey
    ) return;
    viewport.resetIfRevision(
      timeScaleDefaults(deps.timeframe),
      "market-change",
      expectedViewportRevision,
    );
  });
  refs.autoFitRaf.current = frame;
}

function initializeReplaySession(
  runtime: ChartRuntimeRefs,
  refs: CandleRefs,
  deps: PriceChartCandleDeps,
) {
  const replaySessionId = deps.replaySessionId;
  if (!replaySessionId) return;
  refs.initializedReplaySession.current = replaySessionId;
  refs.lastAutoFitLength.current = deps.candles.length;
  refs.fitted.current = true;
  const viewport = runtime.viewport.current;
  if (runtime.replayViewportInitRaf.current !== null) {
    cancelAnimationFrame(runtime.replayViewportInitRaf.current);
  }
  const expectedReplayMarketSeriesKey = deps.marketSeriesKey;
  const frame = requestAnimationFrame(() => {
    if (runtime.replayViewportInitRaf.current !== frame) return;
    runtime.replayViewportInitRaf.current = null;
    if (
      runtime.activeReplaySession.current !== replaySessionId ||
      runtime.activeMarketSeriesKey.current !== expectedReplayMarketSeriesKey ||
      runtime.viewport.current !== viewport
    ) return;
    if (viewport) initializeReplaySessionViewport(viewport, runtime.candles.current.length);
  });
  runtime.replayViewportInitRaf.current = frame;
}

function resetAutoFitViewport(
  runtime: ChartRuntimeRefs,
  refs: CandleRefs,
  deps: PriceChartCandleDeps,
  state: CandleWindowState,
  markComplete: boolean,
) {
  refs.lastAutoFitLength.current = deps.candles.length;
  refs.fitted.current = markComplete;
  const viewport = runtime.viewport.current;
  if (!state.dataWindowReset || !viewport) {
    viewport?.reset(timeScaleDefaults(deps.timeframe), "market-change");
    return;
  }
  if (refs.autoFitRaf.current !== null) cancelAnimationFrame(refs.autoFitRaf.current);
  const scheduledSnapshot = viewport.snapshot();
  const expectedFirstTime = deps.candles[0]?.time;
  const expectedLastTime = deps.candles.at(-1)?.time;
  const frame = requestAnimationFrame(() => {
    if (refs.autoFitRaf.current !== frame) return;
    refs.autoFitRaf.current = null;
    const currentCandles = runtime.candles.current;
    const currentViewport = viewport.snapshot();
    const supersededByProgrammaticWrite =
      currentViewport.programmaticWrites !== scheduledSnapshot.programmaticWrites;
    const supersededByUserInput =
      currentViewport.revision !== scheduledSnapshot.revision && currentViewport.cause === "user";
    if (
      runtime.viewport.current !== viewport ||
      supersededByProgrammaticWrite ||
      supersededByUserInput ||
      currentCandles[0]?.time !== expectedFirstTime ||
      currentCandles.at(-1)?.time !== expectedLastTime
    ) return;
    viewport.reset(timeScaleDefaults(deps.timeframe), "market-change");
  });
  refs.autoFitRaf.current = frame;
}

function realignReplayViewport(runtime: ChartRuntimeRefs, deps: PriceChartCandleDeps) {
  const logicalRange = runtime.chart.current?.timeScale().getVisibleLogicalRange();
  if (!shouldRealignReplayViewport(logicalRange, deps.candles.length)) return;
  const dataLength = deps.candles.length;
  requestAnimationFrame(() => {
    const currentChart = runtime.chart.current;
    if (!currentChart) return;
    if (deps.replayActive && shouldRealignReplayViewport(currentChart.timeScale().getVisibleLogicalRange(), dataLength)) {
      const viewport = runtime.viewport.current;
      if (viewport) keepLatestBarInView(currentChart, viewport, dataLength);
    }
  });
}

function applyCandleViewportPolicy(
  runtime: ChartRuntimeRefs,
  refs: CandleRefs,
  deps: PriceChartCandleDeps,
  state: CandleWindowState,
) {
  const autoFit = decideAutoFitCandleWindow({
    previousLength: state.previous.length,
    nextLength: deps.candles.length,
    alreadyFitted: refs.fitted.current,
    lastAutoFitLength: refs.lastAutoFitLength.current,
    structuralDataWindowChange: state.structuralDataWindowChange,
    dataWindowReset: state.dataWindowReset,
    replayActive: deps.replayActive,
  });
  const initializeReplay = shouldInitializeReplayViewport(
    deps.replaySessionId,
    refs.initializedReplaySession.current,
    deps.candles.length,
  );
  const resetToMarket =
    refs.pendingMarketViewportReset.current && deps.candles.length > 0 && !deps.replayActive;
  if (resetToMarket) {
    resetToCurrentMarket(runtime, refs, deps, state);
  } else if (initializeReplay && deps.replaySessionId) {
    initializeReplaySession(runtime, refs, deps);
  } else if (autoFit.fitContent) {
    resetAutoFitViewport(runtime, refs, deps, state, autoFit.markComplete);
  } else if (deps.replayActive) {
    realignReplayViewport(runtime, deps);
  }
}

export function finishCandleUpdate(
  runtime: ChartRuntimeRefs,
  refs: CandleRefs,
  deps: PriceChartCandleDeps,
  state: CandleWindowState,
  bullColor: string,
  bearColor: string,
) {
  refs.prevCandles.current = deps.candles;
  refs.prevTheme.current = deps.theme;
  refs.appliedMarketSeriesKey.current = deps.marketSeriesKey;
  deps.writeTimeScaleWhitespace(deps.candles);
  const last = state.last;
  if (last) {
    runtime.candleSeries.current?.applyOptions({
      priceLineColor: last.close >= last.open ? bullColor : bearColor,
    });
  }
  applyCandleViewportPolicy(runtime, refs, deps, state);
  deps.scheduleVersionBump();
}
