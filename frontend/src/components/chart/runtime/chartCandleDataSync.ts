import type { Candle } from "@/types";
import type { ISeriesApi, LogicalRange } from "lightweight-charts";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";
import type { PriceChartCandleDeps } from "./usePriceChartCandles";
import {
  measureChartPerformance,
  measureChartSeriesWrite,
} from "@/services/chartPerformanceProbe";
import {
  interpolateReplayCandle,
  replayAppendedCandles,
  replayCandleAnimationDuration,
  replayCandleAnimationStart,
  replayCandlesEqual,
  shouldFreezeReplayCandleAnimation,
} from "../replayCandlePresentation";
import { resolveRealtimeSeriesUpdatePlan } from "@/services/market-data/candleSeries";
import { isCandleDataWindowReset } from "../chartDataWindowPolicy";
import { logicalRangeAfterDataReplacement, updateCandleLookup } from "../priceChartModel";

export type CandleRefs = Pick<
  ChartRuntimeRefs,
  | "appliedMarketSeriesKey"
  | "autoFitRaf"
  | "candleAnimationRaf"
  | "candleByTime"
  | "fitted"
  | "historyPrependViewportRaf"
  | "initializedReplaySession"
  | "lastAutoFitLength"
  | "pendingMarketViewportReset"
  | "prevCandles"
  | "prevTheme"
  | "renderedCandleCount"
  | "renderedLatestCandle"
  | "replayViewportInitRaf"
>;

type CandleSeriesWriter = {
  setCandleData: (source: readonly Candle[]) => void;
  updateCandle: (candle: Candle) => void;
};

export type CandleWindowState = {
  previous: Candle[];
  last: Candle | undefined;
  updatePlan: ReturnType<typeof resolveRealtimeSeriesUpdatePlan>;
  replayBurst: Candle[] | null;
  structuralDataWindowChange: boolean;
  dataWindowReset: boolean;
  visibleRangeBeforeReplace: LogicalRange | null | undefined;
};

export function createCandleSeriesWriter(series: ISeriesApi<"Candlestick">): CandleSeriesWriter {
  const setCandleData = (source: readonly Candle[]) => {
    const data = measureChartPerformance(
      "candle.projection",
      () => source.map((candle) => ({
        time: candle.time as import("lightweight-charts").UTCTimestamp,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
      })),
      { candles: source.length },
    );
    measureChartSeriesWrite("candle", "setData", data.length, () => series.setData(data));
  };
  const updateCandle = (candle: Candle) =>
    measureChartSeriesWrite("candle", "update", 1, () =>
      series.update({
        time: candle.time as import("lightweight-charts").UTCTimestamp,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
      }),
    );
  return { setCandleData, updateCandle };
}

export function cancelCandleAnimation(refs: CandleRefs): boolean {
  const animationWasRunning = refs.candleAnimationRaf.current !== null;
  if (refs.candleAnimationRaf.current !== null) {
    cancelAnimationFrame(refs.candleAnimationRaf.current);
    refs.candleAnimationRaf.current = null;
  }
  return animationWasRunning;
}

export function shouldFreezeCandleUpdate(
  refs: CandleRefs,
  deps: PriceChartCandleDeps,
  animationWasRunning: boolean,
): boolean {
  const freeze = shouldFreezeReplayCandleAnimation({
    replayActive: deps.replayActive,
    replayPlaying: deps.replayPlaying,
    animationWasRunning,
    activeSessionId: deps.replaySessionId,
    renderedSessionId: refs.initializedReplaySession.current,
    candles: deps.candles,
    renderedCandles: refs.prevCandles.current,
  });
  if (!freeze) return false;
  const renderedCount = Math.min(refs.renderedCandleCount.current, deps.candles.length);
  const renderedLatest = refs.renderedLatestCandle.current;
  if (renderedCount > 0 && renderedLatest) {
    refs.prevCandles.current = [...deps.candles.slice(0, renderedCount - 1), renderedLatest];
  }
  refs.prevTheme.current = deps.theme;
  deps.scheduleVersionBump();
  return true;
}

export function resetEmptyReplayWindow(refs: CandleRefs, candles: Candle[]) {
  if (candles.length !== 0) return;
  refs.fitted.current = false;
  refs.lastAutoFitLength.current = 0;
  refs.initializedReplaySession.current = null;
  if (refs.replayViewportInitRaf.current !== null) {
    cancelAnimationFrame(refs.replayViewportInitRaf.current);
    refs.replayViewportInitRaf.current = null;
  }
}

export function prepareCandleWindow(
  runtime: ChartRuntimeRefs,
  refs: CandleRefs,
  deps: PriceChartCandleDeps,
): CandleWindowState {
  const previous = refs.prevCandles.current;
  const last = deps.candles[deps.candles.length - 1];
  const marketSeriesChanged = refs.appliedMarketSeriesKey.current !== deps.marketSeriesKey;
  const sameTheme = refs.prevTheme.current === deps.theme;
  const updatePlan = resolveRealtimeSeriesUpdatePlan(previous, deps.candles, sameTheme);
  const replayBurst = deps.replayPlaying && sameTheme
    ? replayAppendedCandles(previous, deps.candles)
    : null;
  const structuralDataWindowChange =
    sameTheme && previous.length > 0 && deps.candles.length > 0 && updatePlan === "replace";
  const dataWindowReset = isCandleDataWindowReset({
    previous,
    next: deps.candles,
    structuralDataWindowChange,
    marketSeriesChanged,
  });
  const visibleRangeBeforeReplace =
    structuralDataWindowChange && !dataWindowReset && refs.fitted.current
      ? runtime.chart.current?.timeScale().getVisibleLogicalRange()
      : null;
  refs.candleByTime.current = updateCandleLookup(refs.candleByTime.current, deps.candles, updatePlan);
  return {
    previous,
    last,
    updatePlan,
    replayBurst,
    structuralDataWindowChange,
    dataWindowReset,
    visibleRangeBeforeReplace,
  };
}

function renderReplayBurst(
  refs: CandleRefs,
  deps: PriceChartCandleDeps,
  previous: Candle[],
  replayBurst: Candle[],
  writer: CandleSeriesWriter,
) {
  writer.setCandleData(previous);
  const finalizedPrevious = deps.candles[previous.length - 1];
  if (finalizedPrevious?.time === previous.at(-1)?.time) {
    writer.updateCandle(finalizedPrevious);
    refs.renderedLatestCandle.current = finalizedPrevious;
  }
  refs.renderedCandleCount.current = previous.length;
  const duration = replayCandleAnimationDuration(deps.replaySpeed);
  let burstIndex = 0;
  let target = replayBurst[burstIndex]!;
  let start = replayCandleAnimationStart(null, target);
  let startedAt: number | null = null;
  const updateRendered = (candle: Candle) => {
    writer.updateCandle(candle);
    refs.renderedLatestCandle.current = candle;
  };
  const renderBurstFrame = (now: number) => {
    if (startedAt == null) startedAt = now;
    const progress = (now - startedAt) / duration;
    updateRendered(interpolateReplayCandle(start, target, progress));
    deps.scheduleVersionBump();
    if (progress < 1) {
      refs.candleAnimationRaf.current = requestAnimationFrame(renderBurstFrame);
      return;
    }
    burstIndex += 1;
    if (burstIndex >= replayBurst.length) {
      refs.renderedCandleCount.current = deps.candles.length;
      refs.candleAnimationRaf.current = null;
      return;
    }
    target = replayBurst[burstIndex]!;
    start = replayCandleAnimationStart(null, target);
    startedAt = null;
    updateRendered(start);
    refs.renderedCandleCount.current = previous.length + burstIndex + 1;
    refs.candleAnimationRaf.current = requestAnimationFrame(renderBurstFrame);
  };
  updateRendered(start);
  refs.renderedCandleCount.current = previous.length + 1;
  refs.candleAnimationRaf.current = requestAnimationFrame(renderBurstFrame);
}

function renderRealtimeCandle(
  refs: CandleRefs,
  deps: PriceChartCandleDeps,
  state: CandleWindowState,
  writer: CandleSeriesWriter,
) {
  if (state.updatePlan === "append") {
    const penultimate = deps.candles[deps.candles.length - 2];
    writer.updateCandle(penultimate);
  }
  const target = state.last!;
  const start = replayCandleAnimationStart(refs.renderedLatestCandle.current, target);
  if (deps.replayPlaying && !replayCandlesEqual(start, target)) {
    const duration = replayCandleAnimationDuration(deps.replaySpeed);
    let startedAt: number | null = null;
    const renderFrame = (now: number) => {
      if (startedAt == null) startedAt = now;
      const rendered = interpolateReplayCandle(start, target, (now - startedAt) / duration);
      writer.updateCandle(rendered);
      refs.renderedLatestCandle.current = rendered;
      deps.scheduleVersionBump();
      if (!replayCandlesEqual(rendered, target)) {
        refs.candleAnimationRaf.current = requestAnimationFrame(renderFrame);
      } else {
        refs.candleAnimationRaf.current = null;
      }
    };
    writer.updateCandle(start);
    refs.renderedLatestCandle.current = start;
    refs.candleAnimationRaf.current = requestAnimationFrame(renderFrame);
  } else {
    writer.updateCandle(target);
    refs.renderedLatestCandle.current = target;
  }
  refs.renderedCandleCount.current = deps.candles.length;
}

function restoreHistoryViewport(
  runtime: ChartRuntimeRefs,
  refs: CandleRefs,
  restoredRange: LogicalRange | null,
) {
  if (!restoredRange) return;
  if (refs.historyPrependViewportRaf.current !== null) {
    cancelAnimationFrame(refs.historyPrependViewportRaf.current);
    refs.historyPrependViewportRaf.current = null;
  }
  const viewport = runtime.viewport.current;
  const revision = viewport?.snapshot().revision;
  const frame = requestAnimationFrame(() => {
    if (refs.historyPrependViewportRaf.current !== frame) return;
    refs.historyPrependViewportRaf.current = null;
    if (runtime.viewport.current !== viewport) return;
    if (viewport && revision != null) {
      viewport.setLogicalRangeIfRevision(restoredRange, "history-prepend", revision);
      return;
    }
    viewport?.setLogicalRange(restoredRange, "history-prepend");
  });
  refs.historyPrependViewportRaf.current = frame;
}

function replaceCandleData(
  runtime: ChartRuntimeRefs,
  refs: CandleRefs,
  deps: PriceChartCandleDeps,
  state: CandleWindowState,
  writer: CandleSeriesWriter,
) {
  writer.setCandleData(deps.candles);
  refs.renderedLatestCandle.current = state.last ?? null;
  refs.renderedCandleCount.current = deps.candles.length;
  const restoredRange = logicalRangeAfterDataReplacement(
    state.visibleRangeBeforeReplace ?? null,
    state.previous,
    deps.candles,
  );
  restoreHistoryViewport(runtime, refs, restoredRange);
}

export function applyCandleSeriesUpdate(
  runtime: ChartRuntimeRefs,
  refs: CandleRefs,
  deps: PriceChartCandleDeps,
  state: CandleWindowState,
  writer: CandleSeriesWriter,
) {
  if (deps.replayActive && !deps.replayPlaying && refs.renderedCandleCount.current !== deps.candles.length) {
    writer.setCandleData(deps.candles);
    refs.renderedLatestCandle.current = state.last ?? null;
    refs.renderedCandleCount.current = deps.candles.length;
    return;
  }
  if (state.replayBurst) {
    renderReplayBurst(refs, deps, state.previous, state.replayBurst, writer);
    return;
  }
  if (state.updatePlan === "update-latest" || state.updatePlan === "append") {
    renderRealtimeCandle(refs, deps, state, writer);
    return;
  }
  replaceCandleData(runtime, refs, deps, state, writer);
}
