"use client";
import { useEffect } from "react";
import { useAtomValue } from "jotai";
import { ensureSymbolTickSize } from "@/services/market-data/binanceSymbolMetadata";
import { marketSymbolsAtom } from "@/store/marketSymbolStore";

/**
 * Keep the active symbol's display precision honest.
 *
 * A chart can open for a symbol the startup catalog does not list — restored
 * from localStorage, typed into symbol search, or dropped from a watchlist.
 * This hook registers such a Binance spot symbol and asks the exchange for its
 * real tick size, re-running when a catalog refresh drops the registration.
 * Failures are silent by design: the symbol keeps its 2-decimal fallback.
 */
export function useSymbolTickSize(symbol: string | null | undefined): void {
  const catalog = useAtomValue(marketSymbolsAtom);
  const normalized = symbol?.trim().toUpperCase() ?? "";
  const registered = normalized
    ? catalog.some((entry) => entry.id.toUpperCase() === normalized)
    : false;
  useEffect(() => {
    if (!normalized) return;
    void ensureSymbolTickSize(normalized);
  }, [normalized, registered]);
}
