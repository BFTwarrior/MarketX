"use client";

import { useEffect } from "react";
import type { Timeframe } from "@/types";
import type { ChartRuntimeRefs } from "./chartRuntimeRefs";

/** Keep this many bars of runway on the left before paging in more history. */
const LEFT_HISTORY_PREFETCH_BARS = 120;
/** Coalesce the rapid range notifications a drag produces. */
const HISTORY_PREFETCH_DEBOUNCE_MS = 160;

export type ChartHistoryPagingOptions = {
  ready: boolean;
  onLoadMoreHistory?: ChartRuntimeRefs["loadMoreHistory"]["current"];
  symbol: string;
  timeframe: Timeframe;
  candleCount: number;
};

/**
 * Pages older candles in when the viewport reaches the left edge.
 *
 * Guarded by a generation counter so a response that lands after a symbol or
 * timeframe switch cannot append the previous market's bars, and by
 * `lastLoadMoreFirstTime` so a `retry` result re-opens the same cursor while an
 * `exhausted` one stays closed.
 */
export function useChartHistoryPaging(
  runtime: ChartRuntimeRefs,
  options: ChartHistoryPagingOptions,
) {
  const {
    chart: chartRef,
    candleSeries: candleSeriesRef,
    candles: candlesRef,
    loadMoreHistory: loadMoreHistoryRef,
    loadMoreInFlight: loadMoreInFlightRef,
    loadMoreGeneration: loadMoreGenerationRef,
    lastLoadMoreFirstTime: lastLoadMoreFirstTimeRef,
    pendingMarketViewportReset: pendingMarketViewportResetRef,
    historyPrefetchTimer: historyPrefetchTimerRef,
  } = runtime;
  const { ready, onLoadMoreHistory, symbol, timeframe, candleCount } = options;

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !ready) return;

    const maybeLoadOlderHistory = () => {
      if (pendingMarketViewportResetRef.current) return;
      const loadMore = loadMoreHistoryRef.current;
      if (!loadMore || loadMoreInFlightRef.current) return;
      if (historyPrefetchTimerRef.current !== null) {
        window.clearTimeout(historyPrefetchTimerRef.current);
      }
      historyPrefetchTimerRef.current = window.setTimeout(() => {
        historyPrefetchTimerRef.current = null;
        if (
          pendingMarketViewportResetRef.current ||
          loadMoreInFlightRef.current
        ) {
          return;
        }
        const range = chart.timeScale().getVisibleLogicalRange();
        const first = candlesRef.current[0];
        if (!range || !first) return;
        const candleSeries = candleSeriesRef.current;
        const barsInfo = candleSeries?.barsInLogicalRange(range);
        const barsBefore = barsInfo?.barsBefore ?? range.from;
        if (barsBefore > LEFT_HISTORY_PREFETCH_BARS) return;
        if (lastLoadMoreFirstTimeRef.current === first.time) return;

        const generation = loadMoreGenerationRef.current;
        lastLoadMoreFirstTimeRef.current = first.time;
        loadMoreInFlightRef.current = true;
        // Start in a microtask so synchronous callback throws are also handled.
        Promise.resolve()
          .then(() => loadMore())
          .then((result) => {
            if (generation !== loadMoreGenerationRef.current) return;
            if (result?.status !== "exhausted") {
              // `retry` (including a not-ready/no-op response) must allow the
              // same cursor to be attempted again on the next range notification.
              lastLoadMoreFirstTimeRef.current = null;
            }
          })
          .catch(() => {
            if (generation === loadMoreGenerationRef.current) {
              lastLoadMoreFirstTimeRef.current = null;
            }
          })
          .finally(() => {
            if (generation === loadMoreGenerationRef.current) {
              loadMoreInFlightRef.current = false;
            }
          });
      }, HISTORY_PREFETCH_DEBOUNCE_MS);
    };

    const timeScale = chart.timeScale();
    timeScale.subscribeVisibleLogicalRangeChange(maybeLoadOlderHistory);
    maybeLoadOlderHistory();
    return () => {
      timeScale.unsubscribeVisibleLogicalRangeChange(maybeLoadOlderHistory);
      if (historyPrefetchTimerRef.current !== null) {
        window.clearTimeout(historyPrefetchTimerRef.current);
        historyPrefetchTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candleCount, onLoadMoreHistory, ready, symbol, timeframe]);
}
