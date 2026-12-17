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
 * Bybit, OKX, Gate, and Bitget poll their public quote/candle REST endpoints.
 * Forex/metals/indices (OANDA) poll real pricing (needs OANDA_API_KEY +
 *   OANDA_ACCOUNT_ID; falls back to TwelveData if defined, else shows "--").
 */
import { useEffect } from "react";
import { getMarketDataService } from "@/services/market-data/MarketDataService";
import { getMarketDataState } from "@/store/marketDataStore";
import { usePublicSpotCatalog } from "./usePublicSpotCatalog";
import { startPublicSpotMonthlyVolumeRanking } from "@/services/market-data/monthlyVolumeRanking";

export function useMarketDataBootstrap() {
  useEffect(() => {
    getMarketDataService(); // create + attach to the store (idempotent)
    getMarketDataState().connect();
  }, []);

  usePublicSpotCatalog(startPublicSpotMonthlyVolumeRanking);

  // Tear down on unmount (full app teardown).
  useEffect(() => () => getMarketDataState().disconnect(), []);
}
