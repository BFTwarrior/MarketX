"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { symbolAtom, timeframeAtom, setCandlesAtom, setLoadingAtom } from "@/store/chartStore";
import { getDefaultStore } from "jotai";
import { logAtom } from "@/store/uiStore";
import { getMarketDataState, MAX_CANDLES_PER_SERIES } from "@/store/marketDataStore";
import { useCandles } from "@/hooks/useCandles";
import { getHistoricalDataService } from "@/services/market-data/HistoricalDataService";
import { TF_SECONDS, type Candle, type LoadMoreHistoryResult } from "@/types";
import { findRecentCandleGap, nextGapAction, reconcileFilledGaps } from "@/services/market-data/candleSeries";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { marketSymbolCatalogStatusAtom, marketSymbolsAtom } from "@/store/marketSymbolStore";
import { historyPageBars } from "@/services/market-data/historyPolicy";
import { isAbortError, useMarketSelection } from "./useMarketSelection";
import { useMt5HistoryRefresh } from "./useMt5HistoryRefresh";

/**
 * useMarketData (Phase 1, Step 11) — realtime chart feed.
 *
 * Replaces the previous mock loader. It bridges the chart's selection
 * (`chartStore.symbol/timeframe`) to the realtime pipeline:
 *
 *  1. On symbol/timeframe change → `marketDataStore.selectMarket()` (subscribe
 *     the kline stream, drop the old one) and load history via
 *     `HistoricalDataService` into `marketDataStore`.
 *  2. Continuously mirror the store's candle series for the active key into
 *     `chartStore.candles`, so the rest of the live app (chart, indicators,
 *     SMC and simulator trading) keeps reading `chartStore.candles`
 *     unchanged — now fed by realtime data instead of the mock generator.
 *
 * No sockets are created here; the MarketDataService/providers own connections.
 */
const MAX_BACKFILL_MISSING_BARS = 50;

export interface LoadedGoToHistory {
  candles: Candle[];
  requestedTime: number;
  resolvedTime: number;
}

function useMarketSeries(enabled: boolean) {
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const setCandles = useSetAtom(setCandlesAtom);
  const setLoading = useSetAtom(setLoadingAtom);
  const catalogStatus = useAtomValue(marketSymbolCatalogStatusAtom);
  const catalogSize = useAtomValue(marketSymbolsAtom).length;
  const filledGapsRef = useRef<Set<string>>(new Set());
  const inFlightGapsRef = useRef<Set<string>>(new Set());
  const mt5NeedsFullRefreshRef = useRef<string | null>(null);
  const mt5BackfillPendingRef = useRef<string | null>(null);
  const mt5RefreshSelectionRef = useRef<string | null>(null);
  const olderHistoryInFlightRef = useRef(false);
  const olderHistoryControllerRef = useRef<AbortController | null>(null);
  const olderHistoryGenerationRef = useRef(0);
  const exhaustedOlderHistoryRef = useRef<Set<string>>(new Set());
  const activeKey = `${symbol}:${timeframe}`;
  const activeSelectionRef = useRef(activeKey);
  activeSelectionRef.current = activeKey;
  const [historyReadyKey, setHistoryReadyKey] = useState<string | null>(null);
  const [historyLoadError, setHistoryLoadError] = useState<string | null>(null);
  const [historyRetryToken, setHistoryRetryToken] = useState(0);
  const retryHistory = useCallback(() => {
    setHistoryLoadError(null);
    setHistoryRetryToken((current) => current + 1);
  }, []);

  // Realtime candle series from the store for the active symbol+timeframe.
  const liveCandles = useCandles(symbol, timeframe);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      setHistoryLoadError(null);
    }
  }, [enabled, setLoading, symbol, timeframe]);

  useEffect(() => {
    olderHistoryGenerationRef.current += 1;
    filledGapsRef.current.clear();
    inFlightGapsRef.current.clear();
    olderHistoryControllerRef.current?.abort();
    olderHistoryControllerRef.current = null;
    olderHistoryInFlightRef.current = false;
    exhaustedOlderHistoryRef.current.clear();
    return () => {
      olderHistoryGenerationRef.current += 1;
      olderHistoryControllerRef.current?.abort();
      olderHistoryControllerRef.current = null;
      olderHistoryInFlightRef.current = false;
    };
  }, [activeKey, enabled]);

  return {
    symbol, timeframe, setCandles, setLoading, catalogStatus, catalogSize, filledGapsRef,
    inFlightGapsRef, mt5NeedsFullRefreshRef, mt5BackfillPendingRef, mt5RefreshSelectionRef,
    olderHistoryInFlightRef, olderHistoryControllerRef, olderHistoryGenerationRef,
    exhaustedOlderHistoryRef, activeKey, activeSelectionRef, historyReadyKey,
    setHistoryReadyKey, historyLoadError, setHistoryLoadError, historyRetryToken,
    setHistoryRetryToken, retryHistory, liveCandles, enabled,
  };
}

export type MarketSeries = ReturnType<typeof useMarketSeries>;

function useGapRepair(series: MarketSeries) {
  const {
    symbol, timeframe, filledGapsRef, inFlightGapsRef, activeKey, activeSelectionRef,
    liveCandles, enabled,
  } = series;
  // ---- Repair short realtime gaps without a full page refresh ----
  //
  // The gap is memoised into a stable string identity so the effect below can
  // depend on it instead of on `liveCandles`.
  //
  // A gap is a historical interval; its position does not move when a new candle
  // arrives, so a new candle must not restart the repair. Depending on
  // `liveCandles` cancelled every in-flight backfill once per candle, and because
  // the gap key had already been recorded the gap was never requested again for
  // the rest of that selection - the chart kept the hole until the user switched
  // symbol or timeframe.
  //
  // The identity also carries the two timestamps the request needs, so the effect
  // never has to read the gap object; reading it would pull `liveCandles` back
  // into the dependency list and reintroduce the restart.
  const gapStep = TF_SECONDS[timeframe];
  const recentGapKey = useMemo(() => {
    const gap = findRecentCandleGap(
      liveCandles,
      gapStep,
      MAX_BACKFILL_MISSING_BARS,
    );
    return gap ? `${symbol}|${timeframe}|${gap.afterTime}|${gap.beforeTime}` : null;
  }, [gapStep, liveCandles, symbol, timeframe]);

  useEffect(() => {
    if (!enabled) return;
    // A filled key is only meaningful while its gap still exists. Once the gap is
    // closed the entry can never be matched again, so keeping it leaks one string
    // per repaired gap for the whole lifetime of a selection - and this only
    // became a real leak once the repair actually worked.
    reconcileFilledGaps(filledGapsRef.current, recentGapKey);
    if (!recentGapKey) return;
    const meta = symbol ? getMarketSymbol(symbol) : undefined;
    if (!symbol || !meta || meta.provider === "mt5") return;

    if (
      nextGapAction(filledGapsRef.current, inFlightGapsRef.current, recentGapKey) !==
      "request"
    ) {
      return;
    }

    const [, , afterTimeRaw, beforeTimeRaw] = recentGapKey.split("|");
    const afterTime = Number(afterTimeRaw);
    const beforeTime = Number(beforeTimeRaw);
    const missingBars = Math.round((beforeTime - afterTime) / gapStep) - 1;

    const gapKey = recentGapKey;
    const inFlight = inFlightGapsRef.current;
    inFlight.add(gapKey);
    // Idempotent by design: a request settles through then, catch, or the cleanup
    // below, and those can run in any order. An abort is not a permanent failure,
    // so dropping the marker keeps the gap retryable.
    const settle = () => {
      inFlight.delete(gapKey);
    };

    const limit = Math.min(Math.max(missingBars + 4, 20), 200);
    const controller = new AbortController();
    getHistoricalDataService()
      .loadHistory({
        symbol,
        timeframe,
        limit,
        before: beforeTime,
      }, { signal: controller.signal })
      .then((hist) => {
        settle();
        if (
          controller.signal.aborted ||
          activeSelectionRef.current !== activeKey
        ) return;
        getMarketDataState().setCandles(symbol, timeframe, hist);
        // Only a response that was actually applied counts as filled. If the user
        // moved on, the response was discarded and the gap still needs a repair.
        filledGapsRef.current.add(gapKey);
      })
      .catch((err) => {
        settle();
        if (
          controller.signal.aborted ||
          activeSelectionRef.current !== activeKey ||
          isAbortError(err)
        ) return;
        getDefaultStore().set(
          logAtom,
          "error",
          `Gap backfill failed for ${symbol} ${timeframe}: ${String(err?.message ?? err)}`,
        );
      });
    return () => {
      controller.abort();
      settle();
    };
  }, [activeKey, enabled, gapStep, recentGapKey, symbol, timeframe]);
}

function useOlderHistory(series: MarketSeries) {
  const {
    symbol, timeframe, olderHistoryInFlightRef, olderHistoryControllerRef,
    olderHistoryGenerationRef, exhaustedOlderHistoryRef, activeKey, historyReadyKey, enabled,
  } = series;
  const loadOlderCandles = useCallback(async (): Promise<LoadMoreHistoryResult> => {
    const retry = (): LoadMoreHistoryResult => ({ status: "retry" });
    if (!enabled) return retry();
    if (historyReadyKey !== activeKey) return retry();
    const store = getDefaultStore();

    const current = getMarketDataState().getCandles(symbol, timeframe);
    const first = current[0];
    if (!symbol || !first || olderHistoryInFlightRef.current) return retry();

    const cursorKey = `${symbol}:${timeframe}:${first.time}`;
    if (exhaustedOlderHistoryRef.current.has(cursorKey)) {
      return { status: "exhausted" };
    }

    const generation = olderHistoryGenerationRef.current;
    const controller = new AbortController();
    olderHistoryInFlightRef.current = true;
    olderHistoryControllerRef.current = controller;
    try {
      const page = await getHistoricalDataService().loadHistoryPage(
        {
          symbol,
          timeframe,
          limit: historyPageBars(timeframe),
          before: first.time,
        },
        { signal: controller.signal },
      );
      if (controller.signal.aborted || generation !== olderHistoryGenerationRef.current) {
        return retry();
      }

      const older = page.candles;
      if (older.length === 0) {
        // MT5 marks a genuine end-of-history explicitly. An unannotated empty
        // page is retryable because a cold terminal can return it temporarily.
        if (page.hasMore === false) {
          exhaustedOlderHistoryRef.current.add(cursorKey);
          return { status: "exhausted" };
        }
        return retry();
      }
      if (older[0]!.time >= first.time) {
        if (page.hasMore === false) {
          exhaustedOlderHistoryRef.current.add(cursorKey);
          return { status: "exhausted" };
        }
        return retry();
      }
      getMarketDataState().setCandles(symbol, timeframe, older);
      const merged = getMarketDataState().getCandles(symbol, timeframe);
      if (!merged[0] || merged[0].time >= first.time) {
        // A bounded in-memory window can discard an older page. Once the
        // configured cap is reached, stop this cursor instead of repeatedly
        // downloading pages that the store must discard.
        if (page.hasMore === false || merged.length >= MAX_CANDLES_PER_SERIES) {
          exhaustedOlderHistoryRef.current.add(cursorKey);
          return { status: "exhausted" };
        }
        return retry();
      }
      if (page.hasMore === false) {
        exhaustedOlderHistoryRef.current.add(`${symbol}:${timeframe}:${merged[0].time}`);
      }
      return { status: "loaded" };
    } catch (err) {
      if (isAbortError(err) || generation !== olderHistoryGenerationRef.current) {
        return retry();
      }
      const message = err instanceof Error ? err.message : String(err);
      store.set(logAtom, "warn", `Older history load failed for ${symbol} ${timeframe}: ${message}`);
      return retry();
    } finally {
      if (olderHistoryControllerRef.current === controller) {
        olderHistoryControllerRef.current = null;
        olderHistoryInFlightRef.current = false;
      }
    }
  }, [activeKey, enabled, historyReadyKey, symbol, timeframe]);
  return loadOlderCandles;
}

function useHistoryNavigation(series: MarketSeries) {
  const { symbol, timeframe, activeKey, historyReadyKey, enabled } = series;
  const loadCandlesAroundTime = useCallback(
    async (time: number): Promise<LoadedGoToHistory> => {
      if (!enabled || historyReadyKey !== activeKey) {
        throw new Error("Chart history is not ready yet");
      }
      if (!symbol || !Number.isFinite(time) || time <= 0) {
        throw new Error("A valid symbol and date are required");
      }

      const result = await getHistoricalDataService().loadHistoryAround({
        symbol,
        timeframe,
        time,
        limit: historyPageBars(timeframe),
      });
      const marketData = getMarketDataState();
      marketData.setCandles(symbol, timeframe, result.candles);
      const merged = marketData.getCandles(symbol, timeframe) as Candle[];
      if (!merged.some((candle) => candle.time === result.resolvedTime)) {
        throw new Error("The selected candle could not be retained in the chart history window");
      }
      return {
        candles: merged,
        requestedTime: result.requestedTime,
        resolvedTime: result.resolvedTime,
      };
    },
    [activeKey, enabled, historyReadyKey, symbol, timeframe],
  );
  return loadCandlesAroundTime;
}

export function useMarketData({ enabled = true }: { enabled?: boolean } = {}) {
  const series = useMarketSeries(enabled);
  useMarketSelection(series);
  const { setCandles, activeKey, historyReadyKey, liveCandles } = series;
  // ---- Mirror store candles → chartStore (drives chart/SMC/replay/trade) ----
  useEffect(() => {
    if (!enabled) return;
    if (historyReadyKey !== activeKey) return;
    const nextCandles = liveCandles as Candle[];
    setCandles(nextCandles);
  }, [activeKey, enabled, historyReadyKey, liveCandles, setCandles]);

  useMt5HistoryRefresh(series);
  useGapRepair(series);
  const loadOlderCandles = useOlderHistory(series);
  const loadCandlesAroundTime = useHistoryNavigation(series);
  const { historyLoadError, retryHistory } = series;
  return { loadOlderCandles, loadCandlesAroundTime, historyLoadError, retryHistory };
}
