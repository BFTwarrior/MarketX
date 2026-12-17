import { useAlertEngine } from "@/hooks/useAlertEngine";
import { useTradeRuntime } from "@/hooks/useTradeRuntime";
import { useEffect } from "react";
import { getDefaultStore } from "jotai";
import { getMarketDataService } from "@/services/market-data/MarketDataService";
import { getMarketDataState } from "@/store/marketDataStore";
import { setWorkspaceReadyAtom } from "@/store/authStore";

/**
 * Brings the realtime market-data feed online in the Vite preview.
 *
 * The full app does this inside GlobalRuntime (`useMarketDataBootstrap` and
 * `useWorkspaceBootstrap`), which the preview does not mount. Without the
 * feed, watchlist prices stay empty; without the workspace-ready flag, the
 * chart's history loader is disabled and clicking a watchlist row switches
 * the symbol but draws nothing. The public providers poll over REST, so this
 * works with no API keys or backend.
 */
export function ViteMarketRuntime() {
  useEffect(() => {
    getMarketDataService(); // create + attach to the store (idempotent)
    getMarketDataState().connect();
    const store = getDefaultStore();
    store.set(setWorkspaceReadyAtom, true);
    return () => {
      getMarketDataState().disconnect();
      store.set(setWorkspaceReadyAtom, false);
    };
  }, []);
  useAlertEngine();
  useTradeRuntime();
  return null;
}
