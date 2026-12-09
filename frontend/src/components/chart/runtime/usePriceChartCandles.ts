"use client";

import { useLayoutEffect } from "react";
import type { UTCTimestamp } from "lightweight-charts";
import type { Candle, Timeframe } from "@/types";
import type { Theme } from "@/store/uiStore";

import {
  measureChartPerformance,
  measureChartSeriesWrite,
} from "@/services/chartPerformanceProbe";
import {
  initializeReplaySessionViewport,
  keepLatestBarInView,
  logicalRangeAfterDataReplacement,
  updateCandleLookup,
} from "../priceChartModel";
import {
  shouldInitializeReplayViewport,
  shouldRealignReplayViewport,
} from "../replayViewport";
import { isCandleDataWindowReset } from "../chartDataWindowPolicy";
import { decideAutoFitCandleWindow } from "../chartAutoFitPolicy";
import {
  interpolateReplayCandle,
  replayAppendedCandles,
  replayCandleAnimationDuration,
  replayCandleAnimationStart,
  replayCandlesEqual,
  shouldFreezeReplayCandleAnimation,
} from "../replayCandlePresentation";
import { resolveRealtimeSeriesUpdatePlan } from "@/services/market-data/candleSeries";
import { chartColors } from "../chartTheme";
import { timeScaleDefaults } from "../chartVisualProfile";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";

/**
 * The candle-write effect: project the candle array to series data, diff against
 * what is already rendered, animate the update, and keep the price scale fitted.
 *
 * Extracted from `PriceChart.tsx` (its 362-line effect). Every ref it touches
 * comes from the runtime handle bag, so the hook takes `(rt, deps)` — the same
 * shape as `useChartInstance` / `useChartIndicators`.
 *
 * The refs are read and written through `rt` directly rather than destructured:
 * the React Compiler's immutability rule rejects writes through a hook argument,
 * and `rt` is a bag of refs whose `.current` is meant to be assigned.
 *
 * Readiness is an explicit dependency: the layout effect initially runs before
 * the passive instance-creation effect, including when cached candles already
 * exist. It must retry after creation without waiting for another market tick.
 */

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

export function usePriceChartCandles(
  rt: ChartRuntimeRefs,
  deps: PriceChartCandleDeps,
) {
  const {
    ready,
    candles,
    replayActive,
    replayPlaying,
    replaySessionId,
    replaySpeed,
    scheduleVersionBump,
    marketSeriesKey,
    symbol,
    theme,
    timeframe,
    writeTimeScaleWhitespace,
  } = deps;

  // The React Compiler forbids writing through a hook argument, and this
  // effect assigns `.current` on 14 refs. Destructuring just those into
  // locals keeps the writes legal; everything else is read through `rt`.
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
  } = rt;

  useLayoutEffect(() => {
    const cs = rt.candleSeries.current;
    if (!cs || !ready) return;
    const setCandleData = (source: readonly Candle[]) => {
      const data = measureChartPerformance(
        "candle.projection",
        () =>
          source.map((candle) => ({
            time: candle.time as UTCTimestamp,
            open: candle.open,
            high: candle.high,
            low: candle.low,
            close: candle.close,
          })),
        { candles: source.length },
      );
      measureChartSeriesWrite("candle", "setData", data.length, () => cs.setData(data));
    };
    const updateCandle = (candle: Candle) =>
      measureChartSeriesWrite("candle", "update", 1, () =>
        cs.update({
          time: candle.time as UTCTimestamp,
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
        }),
      );
    const animationWasRunning = candleAnimationRafRef.current !== null;
    if (candleAnimationRafRef.current !== null) {
      cancelAnimationFrame(candleAnimationRafRef.current);
      candleAnimationRafRef.current = null;
    }

    // Pause means freeze the candle exactly where the user pressed the button.
    // The authoritative candle batch is already in `candles`, so applying it
    // here would make the remaining candles appear after playback was paused.
    if (shouldFreezeReplayCandleAnimation({
      replayActive,
      replayPlaying,
      animationWasRunning,
      activeSessionId: replaySessionId,
      renderedSessionId: initializedReplaySessionRef.current,
      candles,
      renderedCandles: prevCandlesRef.current,
    })) {
      const renderedCount = Math.min(renderedCandleCountRef.current, candles.length);
      const renderedLatest = renderedLatestCandleRef.current;
      if (renderedCount > 0 && renderedLatest) {
        prevCandlesRef.current = [...candles.slice(0, renderedCount - 1), renderedLatest];
      }
      prevThemeRef.current = theme;
      scheduleVersionBump();
      return;
    }
    // Empty series => symbol/timeframe changed or a Replay track is between its
    // reset and hydration events. The next non-empty Replay window must get its
    // stable logical span again, even when the backend keeps the same session id.
    if (candles.length === 0) {
      fittedRef.current = false;
      lastAutoFitLengthRef.current = 0;
      initializedReplaySessionRef.current = null;
      if (replayViewportInitRafRef.current !== null) {
        cancelAnimationFrame(replayViewportInitRafRef.current);
        replayViewportInitRafRef.current = null;
      }
    }
    const c = chartColors(theme);

    const prev = prevCandlesRef.current;
    const last = candles[candles.length - 1];
    const marketSeriesChanged =
      appliedMarketSeriesKeyRef.current !== marketSeriesKey;

    // Realtime fast path: a forming-bar tick (same length, same last time) or a
    // single appended bar → series.update() instead of a full setData. Smooth
    // O(1) updates (TradingView-style). Anything else (symbol/timeframe change,
    // history load, replay slice, theme change) → setData.
    const sameTheme = prevThemeRef.current === theme;
    const updatePlan = resolveRealtimeSeriesUpdatePlan(prev, candles, sameTheme);
    const replayBurst = replayPlaying && sameTheme ? replayAppendedCandles(prev, candles) : null;
    const structuralDataWindowChange = sameTheme && prev.length > 0 && candles.length > 0 && updatePlan === "replace";
    const dataWindowReset = isCandleDataWindowReset({
      previous: prev,
      next: candles,
      structuralDataWindowChange,
      marketSeriesChanged,
    });
    const visibleRangeBeforeReplace =
      structuralDataWindowChange && !dataWindowReset && fittedRef.current
        ? rt.chart.current?.timeScale().getVisibleLogicalRange()
        : null;
    candleByTimeRef.current = updateCandleLookup(candleByTimeRef.current, candles, updatePlan);

    if (replayActive && !replayPlaying && renderedCandleCountRef.current !== candles.length) {
      setCandleData(candles);
      renderedLatestCandleRef.current = last ?? null;
      renderedCandleCountRef.current = candles.length;
    } else if (replayBurst) {
      // A backend clock commit finalizes the overlapping forming bar, then
      // appends one or more newly revealed bars. Present only those new bars
      // at the selected updates-per-second rate.
      setCandleData(prev);
      const finalizedPrevious = candles[prev.length - 1];
      if (finalizedPrevious?.time === prev.at(-1)?.time) {
        updateCandle(finalizedPrevious);
        renderedLatestCandleRef.current = finalizedPrevious;
      }
      renderedCandleCountRef.current = prev.length;
      const duration = replayCandleAnimationDuration(replaySpeed);
      let burstIndex = 0;
      let target = replayBurst[burstIndex]!;
      let start = replayCandleAnimationStart(null, target);
      let startedAt: number | null = null;
      const updateRendered = (candle: Candle) => {
        updateCandle(candle);
        renderedLatestCandleRef.current = candle;
      };
      const renderBurstFrame = (now: number) => {
        if (startedAt == null) startedAt = now;
        const progress = (now - startedAt) / duration;
        updateRendered(interpolateReplayCandle(start, target, progress));
        scheduleVersionBump();
        if (progress < 1) {
          candleAnimationRafRef.current = requestAnimationFrame(renderBurstFrame);
          return;
        }
        burstIndex += 1;
        if (burstIndex >= replayBurst.length) {
          renderedCandleCountRef.current = candles.length;
          candleAnimationRafRef.current = null;
          return;
        }
        target = replayBurst[burstIndex]!;
        start = replayCandleAnimationStart(null, target);
        startedAt = null;
        updateRendered(start);
        renderedCandleCountRef.current = prev.length + burstIndex + 1;
        candleAnimationRafRef.current = requestAnimationFrame(renderBurstFrame);
      };
      updateRendered(start);
      renderedCandleCountRef.current = prev.length + 1;
      candleAnimationRafRef.current = requestAnimationFrame(renderBurstFrame);
    } else if (updatePlan === "update-latest" || updatePlan === "append") {
      // On append, finalize the previously-forming (now penultimate) bar first.
      if (updatePlan === "append") {
        const penult = candles[candles.length - 2];
        updateCandle(penult);
      }
      const target = last!;
      const start = replayCandleAnimationStart(renderedLatestCandleRef.current, target);
      if (replayPlaying && !replayCandlesEqual(start, target)) {
        const duration = replayCandleAnimationDuration(replaySpeed);
        let startedAt: number | null = null;
        const renderFrame = (now: number) => {
          if (startedAt == null) startedAt = now;
          const rendered = interpolateReplayCandle(start, target, (now - startedAt) / duration);
          updateCandle(rendered);
          renderedLatestCandleRef.current = rendered;
          scheduleVersionBump();
          if (!replayCandlesEqual(rendered, target)) {
            candleAnimationRafRef.current = requestAnimationFrame(renderFrame);
          } else {
            candleAnimationRafRef.current = null;
          }
        };
        updateCandle(start);
        renderedLatestCandleRef.current = start;
        candleAnimationRafRef.current = requestAnimationFrame(renderFrame);
      } else {
        updateCandle(target);
        renderedLatestCandleRef.current = target;
      }
      renderedCandleCountRef.current = candles.length;
    } else {
      setCandleData(candles);
      renderedLatestCandleRef.current = last ?? null;
      renderedCandleCountRef.current = candles.length;
      const restoredRange = logicalRangeAfterDataReplacement(visibleRangeBeforeReplace ?? null, prev, candles);
      if (restoredRange) {
        if (historyPrependViewportRafRef.current !== null) {
          cancelAnimationFrame(historyPrependViewportRafRef.current);
          historyPrependViewportRafRef.current = null;
        }
        const viewport = rt.viewport.current;
        const revision = viewport?.snapshot().revision;
        const frame = requestAnimationFrame(() => {
          if (historyPrependViewportRafRef.current !== frame) return;
          historyPrependViewportRafRef.current = null;
          if (rt.viewport.current !== viewport) return;
          if (viewport && revision != null) {
            viewport.setLogicalRangeIfRevision(restoredRange, "history-prepend", revision);
            return;
          }
          viewport?.setLogicalRange(restoredRange, "history-prepend");
        });
        historyPrependViewportRafRef.current = frame;
      }
    }

    prevCandlesRef.current = candles;
    prevThemeRef.current = theme;
    appliedMarketSeriesKeyRef.current = marketSeriesKey;
    writeTimeScaleWhitespace(candles);
    if (last) {
      cs.applyOptions({
        priceLineColor: last.close >= last.open ? c.bull : c.bear,
      });
    }

    // Establish the latest-bar viewport once on the first non-empty load;
    // afterwards leave the user's pan/zoom intact for realtime ticks and
    // one-by-one replay playback.
    const autoFit = decideAutoFitCandleWindow({
      previousLength: prev.length,
      nextLength: candles.length,
      alreadyFitted: fittedRef.current,
      lastAutoFitLength: lastAutoFitLengthRef.current,
      structuralDataWindowChange,
      dataWindowReset,
      replayActive,
    });

    const initializeReplayViewport = shouldInitializeReplayViewport(
      replaySessionId,
      initializedReplaySessionRef.current,
      candles.length,
    );

    const resetToLatestMarket =
      pendingMarketViewportResetRef.current &&
      candles.length > 0 &&
      !replayActive;

    if (resetToLatestMarket) {
      pendingMarketViewportResetRef.current = false;
      lastAutoFitLengthRef.current = candles.length;
      fittedRef.current = true;
      const viewport = rt.viewport.current;
      if (dataWindowReset && viewport) {
        // Candle and indicator effects reconcile in declaration order. Delay a
        // market reset by one frame so old-symbol overlay values cannot enter
        // the new symbol's autoscale and visibly squash/expand the candles.
        if (autoFitRafRef.current !== null) {
          cancelAnimationFrame(autoFitRafRef.current);
        }
        const expectedMarketSeriesKey = marketSeriesKey;
        const expectedViewportRevision = viewport.snapshot().revision;
        const frame = requestAnimationFrame(() => {
          if (autoFitRafRef.current !== frame) return;
          autoFitRafRef.current = null;
          if (
            rt.viewport.current !== viewport ||
            rt.activeMarketSeriesKey.current !== expectedMarketSeriesKey
          ) {
            return;
          }
          viewport.resetIfRevision(
            timeScaleDefaults(timeframe),
            "market-change",
            expectedViewportRevision,
          );
        });
        autoFitRafRef.current = frame;
      } else {
        viewport?.reset(timeScaleDefaults(timeframe), "market-change");
      }
    } else if (initializeReplayViewport && replaySessionId) {
      initializedReplaySessionRef.current = replaySessionId;
      lastAutoFitLengthRef.current = candles.length;
      fittedRef.current = true;
      const viewport = rt.viewport.current;
      if (replayViewportInitRafRef.current !== null) {
        cancelAnimationFrame(replayViewportInitRafRef.current);
      }
      const expectedReplayMarketSeriesKey = marketSeriesKey;
      const frame = requestAnimationFrame(() => {
        if (replayViewportInitRafRef.current !== frame) return;
        replayViewportInitRafRef.current = null;
        if (
          rt.activeReplaySession.current !== replaySessionId ||
          rt.activeMarketSeriesKey.current !== expectedReplayMarketSeriesKey ||
          rt.viewport.current !== viewport
        ) return;
        if (viewport) {
          initializeReplaySessionViewport(viewport, rt.candles.current.length);
        }
      });
      replayViewportInitRafRef.current = frame;
    } else if (autoFit.fitContent) {
      lastAutoFitLengthRef.current = candles.length;
      fittedRef.current = autoFit.markComplete;
      const viewport = rt.viewport.current;
      if (dataWindowReset && viewport) {
        // The indicator effects run after this candle effect. A disjoint candle
        // replacement can therefore coexist for one commit with indicator
        // series from the old timeline; fitting synchronously would include
        // those stale points and keep the new candles offscreen after cleanup.
        // Defer one frame so all series have reconciled, while retaining the
        // usual revision/data guards against overriding newer user input.
        if (autoFitRafRef.current !== null) {
          cancelAnimationFrame(autoFitRafRef.current);
        }
        const scheduledSnapshot = viewport.snapshot();
        const expectedFirstTime = candles[0]?.time;
        const expectedLastTime = candles.at(-1)?.time;
        const frame = requestAnimationFrame(() => {
          if (autoFitRafRef.current !== frame) return;
          autoFitRafRef.current = null;
          const currentCandles = rt.candles.current;
          const currentViewport = viewport.snapshot();
          const supersededByProgrammaticWrite =
            currentViewport.programmaticWrites !== scheduledSnapshot.programmaticWrites;
          const supersededByUserInput =
            currentViewport.revision !== scheduledSnapshot.revision &&
            currentViewport.cause === "user";
          if (
            rt.viewport.current !== viewport ||
            supersededByProgrammaticWrite ||
            supersededByUserInput ||
            currentCandles[0]?.time !== expectedFirstTime ||
            currentCandles.at(-1)?.time !== expectedLastTime
          ) {
            return;
          }
          viewport.reset(timeScaleDefaults(timeframe), "market-change");
        });
        autoFitRafRef.current = frame;
      } else {
        viewport?.reset(timeScaleDefaults(timeframe), "market-change");
      }
    } else if (
      replayActive &&
      shouldRealignReplayViewport(rt.chart.current?.timeScale().getVisibleLogicalRange(), candles.length)
    ) {
      const dataLength = candles.length;
      requestAnimationFrame(() => {
        const chart = rt.chart.current;
        if (!chart) return;
        if (replayActive && shouldRealignReplayViewport(chart.timeScale().getVisibleLogicalRange(), dataLength)) {
          const viewport = rt.viewport.current;
          if (viewport) keepLatestBarInView(chart, viewport, dataLength);
        }
      });
    }
    scheduleVersionBump();
  // Refs come from the chart runtime and therefore have stable identity.
  // They are deliberately left out of the dependency list: adding them is
  // noise and would bury real prop/state dependency mistakes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    ready,
    candles,
    replayActive,
    replayPlaying,
    replaySessionId,
    replaySpeed,
    scheduleVersionBump,
    marketSeriesKey,
    symbol,
    theme,
    timeframe,
  ]);
}
