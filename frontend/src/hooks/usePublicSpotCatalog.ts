import { useEffect } from "react";
import { getDefaultStore } from "jotai";
import { fetchPublicSpotCatalog, PUBLIC_VENUES } from "@/services/market-data/publicExchangeData";
import { getAllMarketSymbols, mergeMarketSymbols } from "@/services/market-data/symbols";
import { marketSymbolsAtom, unavailableExchangesAtom } from "@/store/marketSymbolStore";
import { refreshPublicSpotWatchlistsAtom } from "@/store/watchlistStore";
import type { MarketSymbol } from "@/types";

type OnCatalog = (symbols: MarketSymbol[]) => () => void;

/** Network recovery bypasses the backoff, but never starts a second catalog request. */
export function usePublicSpotCatalog(onCatalog?: OnCatalog) {
  useEffect(() => {
    let disposed = false;
    let busy = false;
    let delay = 5_000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopConsumer: (() => void) | undefined;
    const refresh = async () => {
      if (busy || disposed) return;
      clearTimeout(timer);
      busy = true;
      try {
        const symbols = await fetchPublicSpotCatalog();
        if (disposed) return;
        const providers = new Set(symbols.map(s => s.provider));
        const missing = PUBLIC_VENUES.filter(provider => !providers.has(provider));
        const store = getDefaultStore();
        store.set(unavailableExchangesAtom, missing);
        if (symbols.length) {
          mergeMarketSymbols(symbols);
          const all = getAllMarketSymbols();
          store.set(marketSymbolsAtom, all);
          store.set(refreshPublicSpotWatchlistsAtom);
          stopConsumer?.();
          stopConsumer = onCatalog?.(all);
        }
        if (missing.length) {
          timer = setTimeout(refresh, delay);
          delay = Math.min(120_000, delay * 2);
        } else {
          delay = 5_000;
          timer = setTimeout(refresh, 15 * 60_000);
        }
      } finally {
        busy = false;
      }
    };
    void refresh();
    window.addEventListener("online", refresh);
    return () => {
      disposed = true;
      window.removeEventListener("online", refresh);
      clearTimeout(timer);
      stopConsumer?.();
    };
  }, [onCatalog]);
}
