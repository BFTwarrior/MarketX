import { useEffect, useRef } from "react";
import { getMarketDataState } from "@/store/marketDataStore";
import type { SortKey } from "@/store/watchlistStore";

export function useWatchlistQuoteSubscriptions(
  symbols: readonly string[],
  renderedTickers: readonly string[],
  sortKey: SortKey,
) {
  const subscribedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const store = getMarketDataState();
    const desired = new Set(sortKey === "manual" || sortKey === "symbol" ? renderedTickers : symbols);
    const current = subscribedRef.current;
    for (const ticker of current) {
      if (!desired.has(ticker)) store.unsubscribe(ticker);
    }
    for (const ticker of desired) {
      if (!current.has(ticker)) store.subscribe({ symbol: ticker, channels: ["ticker"] });
    }
    subscribedRef.current = desired;
  }, [renderedTickers, sortKey, symbols]);

  useEffect(() => () => {
    const store = getMarketDataState();
    for (const ticker of subscribedRef.current) store.unsubscribe(ticker);
    subscribedRef.current.clear();
  }, []);
}
