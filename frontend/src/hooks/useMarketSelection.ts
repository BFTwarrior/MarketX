"use client";

import { useEffect } from "react";
import { getDefaultStore } from "jotai";
import { logAtom } from "@/store/uiStore";
import { getMarketDataState } from "@/store/marketDataStore";
import { getMarketDataService } from "@/services/market-data/MarketDataService";
import { getHistoricalDataService } from "@/services/market-data/HistoricalDataService";
import { type Candle } from "@/types";
import { canPublishMt5HistoryPage } from "@/services/market-data/mt5HistoryFreshness";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { HISTORY_SELECTION_DEBOUNCE_MS, initialHistoryBars } from "@/services/market-data/historyPolicy";
import type { MarketSeries } from "./useMarketData";
import type { MarketProvider } from "@/types";

const BINANCE_SELECTION_RETRY_DELAYS_MS = [1_000, 3_000] as const;

export function isAbortError(error: unknown): boolean {
  if (!error) return false;
  if (error instanceof DOMException) return error.name === "AbortError";
  return (error as { name?: string }).name === "AbortError";
}

function scheduleHistory(series: MarketSeries, key: string, provider: MarketProvider, hasCachedHistory: boolean, historyLimit: number) {
  const {
    symbol, timeframe, setCandles, setLoading, mt5NeedsFullRefreshRef, mt5BackfillPendingRef,
    activeSelectionRef, setHistoryReadyKey, setHistoryLoadError,
  } = series;
  let cancelled = false;
  const controller = new AbortController();

  // Deferring one tick avoids React Strict Mode's mount/cleanup probe from
  // issuing a real HTTP request. It also collapses rapid timeframe clicks so
  // MT5 only receives work for the selection the user actually stopped on.
  let retryAttempt = 0;
  let requestTimer: number;
  const loadSelectionHistory = () => {
    getHistoricalDataService()
      .loadHistoryPage(
        {
          symbol,
          timeframe,
          limit: historyLimit,
          refresh: provider === "mt5" ? undefined : hasCachedHistory || undefined,
        },
        {
          signal: controller.signal,
        },
      )
      .then((page) => {
        if (cancelled || activeSelectionRef.current !== key) return;
        const hist = page.candles;
        const publishable = provider !== "mt5" || canPublishMt5HistoryPage(page);
        if (provider === "mt5") {
          // A cold read may expose a stale/unknown window while its native
          // refresh is pending. Remember the recovery mode, but never publish
          // that intermediate window: it can be missing the current bar and
          // visibly shift both the time and price scales when replaced.
          mt5NeedsFullRefreshRef.current =
            !publishable
              ? key
              : null;
          mt5BackfillPendingRef.current = page.refreshPending === true ? key : null;
        }
        getMarketDataState().selectMarket(symbol, timeframe);
        if (!publishable) {
          // Mark the selection ready so the MT5 history refresh hook
          // can poll/refresh it. Keep loading (and the keyed series empty)
          // until a coherent authoritative window is available.
          setHistoryReadyKey(key);
          setLoading(true);
          return;
        }
        // Seed history before subscribing. For MT5, candles must come from
        // MT5 rates/history; ticks are used only for quotes/watchlist.
        getMarketDataState().setCandles(symbol, timeframe, hist);
        const nextCandles = getMarketDataState().getCandles(symbol, timeframe) as Candle[];
        setCandles(nextCandles);
        setHistoryReadyKey(key);
        setLoading(false);
        setHistoryLoadError(null);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        if (cancelled || activeSelectionRef.current !== key) return;
        const retryDelay = BINANCE_SELECTION_RETRY_DELAYS_MS[retryAttempt];
        if (provider === "binance" && retryDelay !== undefined) {
          retryAttempt += 1;
          requestTimer = window.setTimeout(loadSelectionHistory, retryDelay);
          return;
        }
        const available = getMarketDataState().getCandles(symbol, timeframe) as Candle[];
        setCandles(available);
        if (provider === "mt5") {
          // Let the bounded active refresh recover a cold/empty first load;
          // otherwise historyReadyKey would remain null and no retry would run.
          getMarketDataState().selectMarket(symbol, timeframe);
          setHistoryReadyKey(key);
        }
        setHistoryLoadError(String(err?.message ?? err));
        setLoading(false);
        getDefaultStore().set(
          logAtom,
          available.length > 0 ? "warn" : "error",
          `History load failed for ${symbol} ${timeframe}: ${String(err?.message ?? err)}`,
        );
      });
  };
  requestTimer = window.setTimeout(loadSelectionHistory, HISTORY_SELECTION_DEBOUNCE_MS);

  return () => {
    cancelled = true;
    window.clearTimeout(requestTimer);
    controller.abort();
  };
}

export function useMarketSelection(series: MarketSeries) {
  const {
    symbol, timeframe, setCandles, setLoading, catalogStatus, catalogSize,
    mt5NeedsFullRefreshRef, mt5BackfillPendingRef, mt5RefreshSelectionRef, setHistoryReadyKey,
    setHistoryLoadError, historyRetryToken, enabled,
  } = series;
  // ---- Select market + load history on symbol/timeframe change ----
  useEffect(() => {
    if (!enabled) return;
    const key = `${symbol}:${timeframe}`;
    setHistoryReadyKey(null);
    setHistoryLoadError(null);
    if (mt5RefreshSelectionRef.current !== key) {
      mt5RefreshSelectionRef.current = key;
      mt5NeedsFullRefreshRef.current = null;
      mt5BackfillPendingRef.current = null;
    }

    const meta = symbol ? getMarketSymbol(symbol) : undefined;
    if (meta?.provider !== "mt5") {
      mt5NeedsFullRefreshRef.current = null;
      mt5BackfillPendingRef.current = null;
    }
    if (!symbol || !meta) {
      // The MT5 registry is hydrated asynchronously from the backend. On a cold
      // page load the chart can mount before /api/v1/mt5/symbols completes; do
      // not clear the chart as "unknown symbol" while the catalog is still
      // loading. The catalog atoms are dependencies below, so this effect runs
      // again and loads history once the backend catalog is ready.
      if (symbol && (catalogStatus === "idle" || catalogStatus === "loading")) {
        setLoading(true);
        return;
      }
      getMarketDataState().setCandles(symbol, timeframe, []);
      setCandles([]);
      setLoading(false);
      setHistoryReadyKey(key);
      setHistoryLoadError(null);
      return;
    }

    getMarketDataService(); // ensure the service exists + is bound to the store

    const marketData = getMarketDataState();
    const cached = marketData.getCandles(symbol, timeframe) as Candle[];
    const hasCachedHistory = cached.length >= initialHistoryBars(timeframe);
    if (cached.length > 0) {
      // Timeframe caches remain in marketDataStore. Paint them synchronously and
      // revalidate in the background instead of covering the chart with a
      // spinner every time the user switches back to an already visited frame.
      marketData.selectMarket(symbol, timeframe);
      setCandles(cached);
      setHistoryReadyKey(key);
      setLoading(false);
      setHistoryLoadError(null);
    } else {
      setLoading(true);
    }

    const historyLimit = initialHistoryBars(timeframe);

    // The MT5 history refresh hook immediately performs one authoritative
    // latest-window refresh for an already painted cache. Do not race it with a
    // second, larger refresh whose later response could regress the forming bar.
    if (hasCachedHistory && meta.provider === "mt5") return;
    return scheduleHistory(series, key, meta.provider, hasCachedHistory, historyLimit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, timeframe, catalogStatus, catalogSize, enabled, historyRetryToken]);
}
