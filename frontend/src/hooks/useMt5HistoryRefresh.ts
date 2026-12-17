"use client";

import { useEffect } from "react";
import { getDefaultStore } from "jotai";
import { logAtom } from "@/store/uiStore";
import { getMarketDataState, MAX_CANDLES_PER_SERIES } from "@/store/marketDataStore";
import { getHistoricalDataService } from "@/services/market-data/HistoricalDataService";
import { invalidateIndicatorHistoryContext } from "@/services/indicatorRuntimeCache";
import { hasDiscontinuousHistoryTail } from "@/services/market-data/candleSeries";
import { canPublishMt5HistoryPage, mt5HistoryFreshnessError } from "@/services/market-data/mt5HistoryFreshness";
import { resolveHistoryRefreshRetry } from "@/services/market-data/historyRefreshRetryPolicy";
import { getMarketSymbol } from "@/services/market-data/symbols";
import {
  initialHistoryBars, mt5ActiveHistoryRequest, mt5HistoryRefreshMs, mt5TailContinuitySeconds,
} from "@/services/market-data/historyPolicy";
import { isAbortError } from "./useMarketSelection";
import type { MarketSeries } from "./useMarketData";
import type { HistoryPageResult } from "@/services/market-data/HistoricalDataService";

const MT5_ACTIVE_REFRESH_RETRY_DELAYS_MS = [1_000, 3_000] as const;
const MT5_PENDING_BACKFILL_POLL_MS = 750;

async function publishHistory(series: MarketSeries, page: HistoryPageResult, waitsForBackfill: boolean, activeController: AbortController) {
  const { symbol, timeframe, mt5NeedsFullRefreshRef, mt5BackfillPendingRef, activeKey } = series;
  if (!canPublishMt5HistoryPage(page)) {
    // A pending cache can finish without becoming authoritative (for
    // example after a bounded backend refresh is exhausted). Escalate the
    // next attempt to an explicit full refresh instead of committing the
    // stale window or polling it forever.
    mt5BackfillPendingRef.current = null;
    mt5NeedsFullRefreshRef.current = activeKey;
    throw new Error(mt5HistoryFreshnessError(page, symbol, timeframe));
  }
  const hist = page.candles;
  const marketData = getMarketDataState();
  if (waitsForBackfill) {
    // The background request used the original countBack window, so its
    // completed snapshot is a safe full replacement for the viewport seed.
    marketData.replaceCandles(symbol, timeframe, hist);
    invalidateIndicatorHistoryContext(symbol, timeframe);
    mt5BackfillPendingRef.current = null;
    mt5NeedsFullRefreshRef.current = null;
    return;
  }
  const current = marketData.getCandles(symbol, timeframe);
  const discontinuous = hasDiscontinuousHistoryTail(
    current,
    hist,
    mt5TailContinuitySeconds(timeframe),
  );
  if (discontinuous) {
    // The first MT5 request can expose a stale terminal cache while the
    // timeframe warms. A tiny latest-bars merge cannot remove that bad
    // window, so re-fetch and authoritatively replace the active cache.
    const replacement = await getHistoricalDataService().loadHistory(
      {
        symbol,
        timeframe,
        limit: Math.min(
          MAX_CANDLES_PER_SERIES,
          Math.max(initialHistoryBars(timeframe), current.length),
        ),
        refresh: true,
      },
      {
        signal: activeController.signal,
      },
    );
    if (activeController.signal.aborted) return;
    marketData.replaceCandles(symbol, timeframe, replacement);
    // A replacement can change the entire warm-up window. Drop the
    // indicator context only after the authoritative replacement succeeds;
    // ordinary tail updates already change the candle-signature cache key
    // and should not force an expensive warm-up reload every poll.
    invalidateIndicatorHistoryContext(symbol, timeframe);
  } else {
    marketData.setCandles(symbol, timeframe, hist);
    if (current.length === 0) {
      invalidateIndicatorHistoryContext(symbol, timeframe);
    }
  }
  mt5NeedsFullRefreshRef.current = null;
}

export function useMt5HistoryRefresh(series: MarketSeries) {
  const {
    symbol, timeframe, setLoading, mt5NeedsFullRefreshRef, mt5BackfillPendingRef, activeKey,
    historyReadyKey, setHistoryLoadError, enabled,
  } = series;
  // ---- MT5 active-chart refresh: update OHLC from MT5 rates, not bid/ask ticks ----
  useEffect(() => {
    if (!enabled) return;
    const meta = symbol ? getMarketSymbol(symbol) : undefined;
    if (!symbol || meta?.provider !== "mt5" || historyReadyKey !== activeKey) {
      return;
    }

    let cancelled = false;
    let inFlight = false;
    let activeController: AbortController | null = null;
    let retryAttempt = 0;
    let retryTimer: number | null = null;

    const refreshLatestBars = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      activeController = new AbortController();
      try {
        const needsFullRefresh = mt5NeedsFullRefreshRef.current === activeKey;
        const waitsForBackfill = mt5BackfillPendingRef.current === activeKey;
        const request = mt5ActiveHistoryRequest(timeframe, needsFullRefresh, waitsForBackfill);
        const page = await getHistoricalDataService().loadHistoryPage(
          {
            symbol,
            timeframe,
            limit: request.limit,
            // A cold first paint already owns a full-window background fill in
            // the backend. Poll its in-memory snapshot instead of issuing an
            // explicit refresh that cannot interrupt the native MT5 call and
            // would only queue behind it.
            refresh: request.refresh,
          },
          {
            signal: activeController.signal,
          },
        );
        if (cancelled) return;
        if (waitsForBackfill && page.refreshPending) {
          if (retryTimer === null) {
            retryTimer = window.setTimeout(() => {
              retryTimer = null;
              void refreshLatestBars();
            }, MT5_PENDING_BACKFILL_POLL_MS);
          }
          return;
        }
        await publishHistory(series, page, waitsForBackfill, activeController);
        if (cancelled) return;
        retryAttempt = 0;
        setHistoryLoadError(null);
        setLoading(false);
        if (retryTimer !== null) {
          window.clearTimeout(retryTimer);
          retryTimer = null;
        }
      } catch (err) {
        if (isAbortError(err)) return;
        if (cancelled) return;
        const message = err instanceof Error ? err.message : String(err);
        getDefaultStore().set(logAtom, "warn", `MT5 latest bars refresh failed for ${symbol} ${timeframe}: ${message}`);
        const hasCandles = getMarketDataState().getCandles(symbol, timeframe).length > 0;
        const retryDecision = resolveHistoryRefreshRetry(
          retryAttempt,
          MT5_ACTIVE_REFRESH_RETRY_DELAYS_MS,
          hasCandles,
        );
        if (retryDecision.delayMs !== null && retryTimer === null) {
          const retryDelay = retryDecision.delayMs;
          retryAttempt += 1;
          retryTimer = window.setTimeout(() => {
            retryTimer = null;
            void refreshLatestBars();
          }, retryDelay);
        } else if (retryDecision.terminalFailure) {
          setHistoryLoadError(
            `MT5 history refresh failed after ${retryAttempt + 1} attempts: ${message}`,
          );
          setLoading(false);
        }
      } finally {
        activeController = null;
        inFlight = false;
      }
    };

    // Revalidate immediately on every active MT5 selection. This turns a fast
    // stale/unknown first paint into an authoritative window without waiting
    // for the timeframe's periodic interval (up to five minutes on 1W/1M).
    void refreshLatestBars();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        retryAttempt = 0;
        void refreshLatestBars();
      }
    }, mt5HistoryRefreshMs(timeframe));
    return () => {
      cancelled = true;
      activeController?.abort();
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      window.clearInterval(timer);
    };
  }, [activeKey, enabled, historyReadyKey, setLoading, symbol, timeframe]);
}
