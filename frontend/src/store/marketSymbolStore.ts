"use client";
import { atom, useAtomValue } from "jotai";
import { getDefaultStore } from "jotai";
import { getMt5Symbols, type Mt5SymbolSnapshot } from "@/services/api/resources/mt5Api";
import { reportFrontendError } from "@/services/feedback/errorReporter";
import { runtimeLogMessage } from "@/services/feedback/runtimeLogs";
import {
  BINANCE_BTCUSDT_PREVIEW,
  getAllMarketSymbols,
  getMarketSymbol,
  marketSymbolFromMt5,
  retainDevelopmentBtcusdtPreview,
  replaceMarketSymbols,
  subscribeMarketSymbolMetadata,
} from "@/services/market-data/symbols";
import { hydrateBinanceSpotMetadata } from "@/services/market-data/binanceSymbolMetadata";
import { resolveCatalogMarketSymbolId } from "@/services/market-data/symbolAliases";
import type { MarketSymbol } from "@/types";
import { setSymbolAtom, symbolAtom } from "./chartStore";
import { logAtom } from "./uiStore";
import { sanitizeWatchlistsForCatalogAtom } from "./watchlistStore";

export type MarketSymbolCatalogStatus = "idle" | "loading" | "ready" | "error";

export const marketSymbolsAtom = atom<MarketSymbol[]>(getAllMarketSymbols());
/**
 * Exchanges whose public catalog could not be reached.
 *
 * The catalog request runs per exchange and an unreachable host is skipped, so
 * without this the only symptom is a short exchange group (Bybit is blocked in
 * some regions). The watchlist reads it to say why a group has no rows instead
 * of silently showing one.
 */
export const unavailableExchangesAtom = atom<string[]>([]);
export const marketSymbolCatalogStatusAtom =
  atom<MarketSymbolCatalogStatus>("idle");
export const mt5SymbolSnapshotAtom = atom<Mt5SymbolSnapshot | null>(null);

/**
 * Bumped whenever a symbol's `tickSize`/`pricePrecision` changes.
 *
 * Binance tick sizes arrive asynchronously, after the first paint. Components
 * that resolve precision straight from the registry subscribe to this atom so
 * the price axis, HUD and last-price tag repaint with the real decimals.
 */
export const marketSymbolMetadataVersionAtom = atom(0);

let metadataSubscriptionBound = false;

/** Bridge registry metadata changes into jotai (idempotent). */
export function bindMarketSymbolMetadata(): void {
  if (metadataSubscriptionBound) return;
  metadataSubscriptionBound = true;
  subscribeMarketSymbolMetadata(() => {
    const store = getDefaultStore();
    store.set(marketSymbolMetadataVersionAtom, (version) => version + 1);
    store.set(marketSymbolsAtom, getAllMarketSymbols());
  });
}

/** Reactive `getMarketSymbol` — re-renders when the tick size is filled in. */
export function useMarketSymbol(symbol: string): MarketSymbol | undefined {
  bindMarketSymbolMetadata();
  useAtomValue(marketSymbolMetadataVersionAtom);
  return getMarketSymbol(symbol);
}

function buildMarketSymbolCatalog(snapshot: Mt5SymbolSnapshot): MarketSymbol[] {
  const streamSymbols = new Set(
    snapshot.streamSymbols.map((symbol) => symbol.trim().toUpperCase()),
  );
  return snapshot.symbols
    .filter((symbol) => symbol.name.trim())
    .map((symbol) =>
      marketSymbolFromMt5(symbol, streamSymbols.has(symbol.name.toUpperCase())),
    )
    .sort((a, b) => a.id.localeCompare(b.id));
}

function includeDevelopmentPreview(symbols: MarketSymbol[]): MarketSymbol[] {
  if (process.env.NODE_ENV !== "development") return symbols;
  return [
    ...symbols.filter((symbol) => symbol.id !== BINANCE_BTCUSDT_PREVIEW.id),
    { ...BINANCE_BTCUSDT_PREVIEW },
  ];
}

function resolveNextCatalogSymbol(
  currentSymbol: string,
  snapshot: Mt5SymbolSnapshot,
  symbols: MarketSymbol[],
): string | undefined {
  const liveSymbolIds = snapshot.streamSymbols
    .map((symbol) => symbol.trim().toUpperCase())
    .filter((symbol) => getMarketSymbol(symbol));
  const currentMeta = currentSymbol ? getMarketSymbol(currentSymbol) : undefined;
  const firstStreamSymbol =
    snapshot.streamSymbols
      .map((symbol) => symbol.trim().toUpperCase())
      .find((symbol) => getMarketSymbol(symbol)) ??
    symbols.find((symbol) => symbol.streamable)?.id ??
    symbols[0].id;
  const currentCanStream =
    currentMeta && (currentMeta.provider !== "mt5" || currentMeta.streamable);
  const resolvedCurrentSymbol = currentSymbol
    ? resolveCatalogMarketSymbolId(currentSymbol, symbols)
    : undefined;
  const preferredStreamSymbol = pickPreferredStreamSymbol(liveSymbolIds);
  const normalizedCurrentSymbol = currentSymbol.trim().toUpperCase();
  return resolvedCurrentSymbol &&
    resolvedCurrentSymbol !== normalizedCurrentSymbol
    ? resolvedCurrentSymbol
    : !currentCanStream
    ? preferredStreamSymbol || firstStreamSymbol
    : undefined;
}

/** Fill every catalog Binance spot symbol with its exchange tick size. */
async function hydrateCatalogTickSizes(
  publish: (symbols: MarketSymbol[]) => void,
): Promise<void> {
  bindMarketSymbolMetadata();
  try {
    await hydrateBinanceSpotMetadata();
  } finally {
    publish(getAllMarketSymbols());
  }
}

export const refreshMt5SymbolCatalogAtom = atom(null, async (get, set) => {
  set(marketSymbolCatalogStatusAtom, "loading");
  try {
    const snapshot = await getMt5Symbols();
    set(mt5SymbolSnapshotAtom, snapshot);

    const symbols = buildMarketSymbolCatalog(snapshot);

    if (symbols.length > 0) {
      const registeredSymbols = includeDevelopmentPreview(symbols);
      replaceMarketSymbols(registeredSymbols);
      set(marketSymbolsAtom, getAllMarketSymbols());
      set(
        sanitizeWatchlistsForCatalogAtom,
        getAllMarketSymbols().map((symbol) => symbol.id),
      );
      const nextSymbol = resolveNextCatalogSymbol(
        get(symbolAtom),
        snapshot,
        symbols,
      );
      if (nextSymbol) {
        set(setSymbolAtom, nextSymbol);
      }
    } else if (retainDevelopmentBtcusdtPreview()) {
      set(marketSymbolsAtom, getAllMarketSymbols());
      if (!get(symbolAtom).trim()) {
        set(setSymbolAtom, BINANCE_BTCUSDT_PREVIEW.id);
      }
    }

    // Binance spot display precision comes from the exchange's PRICE_FILTER,
    // not from the catalog: backfill every registered spot symbol once the
    // catalog settles (cached per symbol, so repeat refreshes are free).
    void hydrateCatalogTickSizes((registered) =>
      set(marketSymbolsAtom, registered),
    );

    set(marketSymbolCatalogStatusAtom, "ready");
    if (snapshot.lastError) {
      const event = snapshot.lastError === "MT5 stream API disabled" ? "mt5.stream-disabled" : "mt5.bridge-warning";
      set(logAtom, "warn", `MT5 symbols bridge status: ${snapshot.lastError}`, { event, symbolCount: symbols.length });
    } else {
      const context = { event: "mt5.catalog-ready", symbolCount: symbols.length } as const;
      set(logAtom, "info", runtimeLogMessage(context), context);
    }
  } catch (error) {
    set(marketSymbolCatalogStatusAtom, "error");
    if (retainDevelopmentBtcusdtPreview()) {
      set(marketSymbolsAtom, getAllMarketSymbols());
      if (!get(symbolAtom).trim()) {
        set(setSymbolAtom, BINANCE_BTCUSDT_PREVIEW.id);
      }
      void hydrateCatalogTickSizes((registered) =>
        set(marketSymbolsAtom, registered),
      );
    }
    reportFrontendError(error, {
      title: "MT5 symbol catalog failed",
      logPrefix: "MT5 symbol catalog failed",
      runtimeLog: { event: "mt5.catalog-failed" },
    });
  }
});

function pickPreferredStreamSymbol(symbols: string[]): string | undefined {
  const available = new Set(symbols);
  for (const symbol of [
    "EURUSD",
    "GBPUSD",
    "XAUUSD",
    "BTCUSD",
    "BTCUSDT",
    "AUDUSD",
    "USDJPY",
  ]) {
    if (available.has(symbol)) return symbol;
  }
  return symbols[0];
}

export function useMarketSymbols(): MarketSymbol[] {
  return useAtomValue(marketSymbolsAtom);
}

export function getMarketSymbolCatalogState(): {
  symbols: MarketSymbol[];
  status: MarketSymbolCatalogStatus;
  snapshot: Mt5SymbolSnapshot | null;
} {
  const store = getDefaultStore();
  return {
    symbols: store.get(marketSymbolsAtom),
    status: store.get(marketSymbolCatalogStatusAtom),
    snapshot: store.get(mt5SymbolSnapshotAtom),
  };
}
