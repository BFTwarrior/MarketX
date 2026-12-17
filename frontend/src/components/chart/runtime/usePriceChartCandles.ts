"use client";

import { useLayoutEffect } from "react";
import type { Candle, Timeframe } from "@/types";
import type { Theme } from "@/store/uiStore";
import { chartColors } from "../chartTheme";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";
import {
  applyCandleSeriesUpdate,
  cancelCandleAnimation,
  createCandleSeriesWriter,
  prepareCandleWindow,
  resetEmptyReplayWindow,
  shouldFreezeCandleUpdate,
} from "./chartCandleDataSync";
import { finishCandleUpdate } from "./chartCandleViewportSync";

export type PriceChartCandleDeps = {
  ready: boolean;
  candles: Candle[];
  replayActive: boolean;
  replayPlaying: boolean;
  replaySessionId: string | null;
  replaySpeed: number;
  scheduleVersionBump: () => void;
  marketSeriesKey: string;
  symbol: string;
  theme: Theme;
  timeframe: Timeframe;
  writeTimeScaleWhitespace: (source: readonly Candle[]) => void;
};

export function usePriceChartCandles(runtime: ChartRuntimeRefs, deps: PriceChartCandleDeps) {
  useLayoutEffect(() => {
    const candleSeries = runtime.candleSeries.current;
    if (!candleSeries || !deps.ready) return;
    const {
      appliedMarketSeriesKey: appliedMarketSeriesKeyRef,
      autoFitRaf: autoFitRafRef,
      candleAnimationRaf: candleAnimationRafRef,
      candleByTime: candleByTimeRef,
      fitted: fittedRef,
      historyPrependViewportRaf: historyPrependViewportRafRef,
      initializedReplaySession: initializedReplaySessionRef,
      lastAutoFitLength: lastAutoFitLengthRef,
      pendingMarketViewportReset: pendingMarketViewportResetRef,
      prevCandles: prevCandlesRef,
      prevTheme: prevThemeRef,
      renderedCandleCount: renderedCandleCountRef,
      renderedLatestCandle: renderedLatestCandleRef,
      replayViewportInitRaf: replayViewportInitRafRef,
    } = runtime;
    const refs = {
      appliedMarketSeriesKey: appliedMarketSeriesKeyRef,
      autoFitRaf: autoFitRafRef,
      candleAnimationRaf: candleAnimationRafRef,
      candleByTime: candleByTimeRef,
      fitted: fittedRef,
      historyPrependViewportRaf: historyPrependViewportRafRef,
      initializedReplaySession: initializedReplaySessionRef,
      lastAutoFitLength: lastAutoFitLengthRef,
      pendingMarketViewportReset: pendingMarketViewportResetRef,
      prevCandles: prevCandlesRef,
      prevTheme: prevThemeRef,
      renderedCandleCount: renderedCandleCountRef,
      renderedLatestCandle: renderedLatestCandleRef,
      replayViewportInitRaf: replayViewportInitRafRef,
    };
    const animationWasRunning = cancelCandleAnimation(refs);
    if (shouldFreezeCandleUpdate(refs, deps, animationWasRunning)) return;
    resetEmptyReplayWindow(refs, deps.candles);

    const colors = chartColors(deps.theme);
    const writer = createCandleSeriesWriter(candleSeries);
    const state = prepareCandleWindow(runtime, refs, deps);
    applyCandleSeriesUpdate(runtime, refs, deps, state, writer);
    finishCandleUpdate(runtime, refs, deps, state, colors.bull, colors.bear);
  // Runtime refs have stable identity and are deliberately omitted.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    deps.ready,
    deps.candles,
    deps.replayActive,
    deps.replayPlaying,
    deps.replaySessionId,
    deps.replaySpeed,
    deps.scheduleVersionBump,
    deps.marketSeriesKey,
    deps.symbol,
    deps.theme,
    deps.timeframe,
  ]);
}
