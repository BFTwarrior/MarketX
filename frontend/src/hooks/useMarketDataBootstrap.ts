"use client";
/**
 * useMarketDataBootstrap (Phase 1, Step 10).
 *
 * Creates the realtime service once. The virtualized watchlist subscribes only
 * its rendered rows, while chart panes own their candle and active-symbol subscriptions.
 *
 * This is intentionally NOT a read hook — it owns subscription lifecycle. It is
 * mounted exactly once (from `GlobalRuntime`). Sockets/polling are managed by the
 * providers, never here directly.
 *
 * Public crypto exchanges provide keyless market data. Binance quotes use
 * bulk 24h REST snapshots while its chart candles use the public WebSocket;
 * Bybit, OKX, and Bitget poll their public quote/candle REST endpoints.
 * Forex/metals/indices (OANDA) poll real pricing (needs OANDA_API_KEY +
 *   OANDA_ACCOUNT_ID; falls back to TwelveData if defined, else shows "--").
 */
import { useEffect } from "react";
import { getMarketDataService } from "@/services/market-data/MarketDataService";
import {
  getAllMarketSymbols,
  mergeMarketSymbols,
} from "@/services/market-data/symbols";
import { getMarketDataState } from "@/store/marketDataStore";
import { refreshPublicSpotWatchlistsAtom } from "@/store/watchlistStore";
import { getDefaultStore } from "jotai";
import { fetchPublicSpotCatalog } from "@/services/market-data/publicExchangeData";
import { marketSymbolsAtom } from "@/store/marketSymbolStore";
import { startPublicSpotMonthlyVolumeRanking } from "@/services/market-data/monthlyVolumeRanking";

export function useMarketDataBootstrap() {
  useEffect(() => {
    getMarketDataService(); // create + attach to the store (idempotent)
    getMarketDataState().connect();
  }, []);

  useEffect(() => {
    let disposed = false;
    let stopMonthlyRanking: (() => void) | undefined;
    void fetchPublicSpotCatalog().then((catalogSymbols) => {
      if (disposed || catalogSymbols.length === 0) return;
      mergeMarketSymbols(catalogSymbols);
      const allSymbols = getAllMarketSymbols();
      const appStore = getDefaultStore();
      appStore.set(marketSymbolsAtom, allSymbols);
      appStore.set(refreshPublicSpotWatchlistsAtom);
      stopMonthlyRanking = startPublicSpotMonthlyVolumeRanking(allSymbols);
    }).catch(() => {
      // Public catalogs are optional; typed exchange symbols remain available.
    });
    return () => {
      disposed = true;
      stopMonthlyRanking?.();
    };
  }, []);

  // Tear down on unmount (full app teardown).
  useEffect(() => () => getMarketDataState().disconnect(), []);
}
