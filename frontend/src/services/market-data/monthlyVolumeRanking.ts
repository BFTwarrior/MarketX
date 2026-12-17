import { atom, getDefaultStore } from "jotai";
import type { MarketQuote, MarketSymbol } from "@/types";
import { getMarketDataState } from "@/store/marketDataStore";
import {
  fetchPublicExchangeQuotes,
  fetchPublicSpot30dTurnover,
  type PublicExchangeId,
} from "./publicExchangeData";

export const monthlyVolumeRankingsAtom = atom<Record<string, number>>({});

const DATABASE_NAME = "marketx-public-monthly-volume";
const DATABASE_VERSION = 1;
const STORE_NAME = "pairs";
const DAY_MS = 86_400_000;
const TOP_TWENTY_CACHE_MS = DAY_MS;
const REMAINDER_CACHE_MS = 7 * DAY_MS;
const FAILED_RETRY_MS = 12 * 60 * 60 * 1000;
const REQUEST_GAP_MS = 1_000;
// Batch remainder updates to avoid repeatedly sorting the full watchlist during slow backfill.
const PUBLISH_EVERY = 100;
const PRIORITY_COUNT = 20;
const RANKING_ALGORITHM_VERSION = 3;
const EXCHANGES: readonly PublicExchangeId[] = ["binance", "okx", "bybit", "bitget", "gate"];
const STABLE_QUOTES = new Set(["USD", "USDT", "USDC", "FDUSD", "BUSD", "TUSD", "DAI", "USDP", "USDE"]);

interface MonthlyVolumeCacheEntry {
  id: string;
  turnoverUsd?: number;
  updatedAt: number;
  retryAt?: number;
  algorithmVersion?: number;
}

const memoryCache = new Map<string, MonthlyVolumeCacheEntry>();
let databaseFlight: Promise<IDBDatabase | null> | null = null;

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (databaseFlight) return databaseFlight;
  databaseFlight = new Promise((resolve) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return databaseFlight;
}

async function readCache(): Promise<MonthlyVolumeCacheEntry[]> {
  const db = await openDatabase();
  if (!db) return [...memoryCache.values()];
  return new Promise((resolve) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => {
      const rows = request.result as MonthlyVolumeCacheEntry[];
      for (const row of rows) memoryCache.set(row.id, row);
      resolve(rows);
    };
    request.onerror = () => resolve([...memoryCache.values()]);
  });
}

async function writeCache(entry: MonthlyVolumeCacheEntry): Promise<void> {
  memoryCache.set(entry.id, entry);
  const db = await openDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(entry);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => resolve();
    transaction.onabort = () => resolve();
  });
}

function toRankingRecord(entries: readonly MonthlyVolumeCacheEntry[]): Record<string, number> {
  const updates: Record<string, number> = {};
  for (const entry of entries) {
    if (entry.turnoverUsd !== undefined && Number.isFinite(entry.turnoverUsd)) {
      updates[entry.id] = entry.turnoverUsd;
    }
  }
  return updates;
}

function publishRankings(entries: readonly MonthlyVolumeCacheEntry[]): void {
  const updates = toRankingRecord(entries);
  if (Object.keys(updates).length === 0) return;
  const store = getDefaultStore();
  store.set(monthlyVolumeRankingsAtom, (current) => ({ ...current, ...updates }));
}

function replaceRankings(entries: readonly MonthlyVolumeCacheEntry[]): void {
  getDefaultStore().set(monthlyVolumeRankingsAtom, toRankingRecord(entries));
}

function waitForVisiblePage(signal: AbortSignal): Promise<void> {
  if (signal.aborted || typeof document === "undefined" || document.visibilityState === "visible") {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const finish = () => {
      document.removeEventListener("visibilitychange", onVisibility);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") finish();
    };
    document.addEventListener("visibilitychange", onVisibility);
    signal.addEventListener("abort", finish, { once: true });
  });
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done, { once: true });
  });
}

function createUsdRates(
  provider: PublicExchangeId,
  symbols: readonly MarketSymbol[],
  quotes: ReadonlyMap<string, MarketQuote>,
): Map<string, number> {
  const rates = new Map<string, number>();
  for (const stable of STABLE_QUOTES) rates.set(stable, 1);
  for (const symbol of symbols) {
    if (symbol.provider !== provider) continue;
    const quote = quotes.get(symbol.id);
    if (!quote || !(quote.last > 0)) continue;
    const base = symbol.base?.toUpperCase();
    const counter = symbol.quote?.toUpperCase();
    if (base && counter && STABLE_QUOTES.has(counter) && !rates.has(base)) {
      rates.set(base, quote.last);
    }
    if (base && counter && STABLE_QUOTES.has(base) && !rates.has(counter)) {
      rates.set(counter, 1 / quote.last);
    }
  }
  return rates;
}

function quoteTurnover(symbol: MarketSymbol, quotes: ReadonlyMap<string, MarketQuote>): number {
  const quote = quotes.get(symbol.id);
  return quote?.quoteVolume24h ?? (quote ? quote.volume * quote.last : 0);
}

export function hasCurrentMonthlyVolumeRank(
  entry: { algorithmVersion?: number; turnoverUsd?: number } | undefined,
): boolean {
  return entry?.algorithmVersion === RANKING_ALGORITHM_VERSION;
}

function isFresh(
  entry: MonthlyVolumeCacheEntry | undefined,
  priority: boolean,
  now: number,
): boolean {
  if (!hasCurrentMonthlyVolumeRank(entry) || entry?.turnoverUsd === undefined || entry.updatedAt <= 0) return false;
  return now - entry.updatedAt < (priority ? TOP_TWENTY_CACHE_MS : REMAINDER_CACHE_MS);
}

/**
 * Fetches the public tickers once, ranks the 20 most active pairs per exchange
 * first, then scans the rest at one daily-candle request per second per exchange.
 * IndexedDB stores only one aggregate per pair (never the 30-candle response).
 */
export function startPublicSpotMonthlyVolumeRanking(
  inputSymbols: readonly MarketSymbol[],
): () => void {
  const controller = new AbortController();
  const signal = controller.signal;
  void runRanking(inputSymbols, signal).catch(() => {});
  return () => controller.abort();
}

async function runRanking(inputSymbols: readonly MarketSymbol[], signal: AbortSignal) {
  const symbols = inputSymbols.filter((symbol) =>
    EXCHANGES.includes(symbol.provider as PublicExchangeId),
  );
  const rankableSymbols = symbols.filter((symbol) => !symbol.realityToken);
  if (symbols.length === 0 || signal.aborted) return;

  const cacheEntries = await readCache();
  const cache = new Map(cacheEntries.map((entry) => [entry.id, entry]));
  const now = Date.now();
  const initial: MonthlyVolumeCacheEntry[] = [];
  const realityTokenIds = new Set(symbols.filter((symbol) => symbol.realityToken).map((symbol) => symbol.id));
  for (const entry of cacheEntries) {
    if (!realityTokenIds.has(entry.id) && hasCurrentMonthlyVolumeRank(entry) && entry.turnoverUsd !== undefined && now - entry.updatedAt < 30 * DAY_MS) {
      initial.push(entry);
    }
  }
  replaceRankings(initial);

  const byExchange = new Map<PublicExchangeId, MarketSymbol[]>(
    EXCHANGES.map((provider) => [
      provider,
      rankableSymbols.filter((symbol) => symbol.provider === provider),
    ]),
  );
  const quotesByExchange = new Map<PublicExchangeId, Map<string, MarketQuote>>();
  await Promise.allSettled(
    EXCHANGES.map(async (provider) => {
      const exchangeSymbols = byExchange.get(provider) ?? [];
      if (exchangeSymbols.length === 0) return;
      const quotes = await fetchPublicExchangeQuotes(provider, exchangeSymbols, signal);
      quotesByExchange.set(provider, quotes);
    }),
  );
  if (signal.aborted) return;

  const allQuotes = [...quotesByExchange.values()].flatMap((quotes) => [...quotes.values()]);
  if (allQuotes.length > 0) {
    getMarketDataState().updateQuotes(allQuotes);
    // Re-run the watchlist sorter once so 24h turnover is visible while the
    // slower 30-day candle scan is warming the cached monthly ranks.
    getDefaultStore().set(monthlyVolumeRankingsAtom, (current) => ({ ...current }));
  }

  for (const provider of EXCHANGES) {
    const exchangeSymbols = byExchange.get(provider) ?? [];
    const quotes = quotesByExchange.get(provider) ?? new Map<string, MarketQuote>();
    const leaders = [...exchangeSymbols]
      .sort((left, right) => quoteTurnover(right, quotes) - quoteTurnover(left, quotes))
      .slice(0, PRIORITY_COUNT);
    const priorityIds = new Set(leaders.map((symbol) => symbol.id));
    const stalePriority = leaders.filter((symbol) => {
      const entry = cache.get(symbol.id);
      return !(hasCurrentMonthlyVolumeRank(entry) && entry?.retryAt && entry.retryAt > Date.now()) &&
        !isFresh(entry, true, Date.now());
    });
    const remainder = [...exchangeSymbols]
      .filter((symbol) => !priorityIds.has(symbol.id))
      .sort((left, right) => quoteTurnover(right, quotes) - quoteTurnover(left, quotes))
      .filter((symbol) => {
        const entry = cache.get(symbol.id);
        return !(hasCurrentMonthlyVolumeRank(entry) && entry?.retryAt && entry.retryAt > Date.now()) &&
          !isFresh(entry, false, Date.now());
      });
    const usdRates = createUsdRates(provider, symbols, quotes);

    void runExchangeQueue(provider, stalePriority, remainder, usdRates, cache, signal).catch(() => {});
  }
}

async function runExchangeQueue(
  provider: PublicExchangeId,
  priority: readonly MarketSymbol[],
  remainder: readonly MarketSymbol[],
  usdRates: ReadonlyMap<string, number>,
  cache: Map<string, MonthlyVolumeCacheEntry>,
  signal: AbortSignal,
) {
  let batch: MonthlyVolumeCacheEntry[] = [];

  const processPair = async (symbol: MarketSymbol) => {
    if (signal.aborted) return;
    await waitForVisiblePage(signal);
    if (signal.aborted) return;
    try {
      const nativeTurnover = await fetchPublicSpot30dTurnover(
        provider,
        symbol.providerSymbol,
        signal,
      );
      const rate = usdRates.get(symbol.quote?.toUpperCase() ?? "");
      if (rate === undefined || !Number.isFinite(rate)) {
        throw new Error("Could not normalize the quote currency to USD.");
      }
      const entry: MonthlyVolumeCacheEntry = {
        id: symbol.id,
        turnoverUsd: nativeTurnover * rate,
        updatedAt: Date.now(),
        algorithmVersion: RANKING_ALGORITHM_VERSION,
      };
      cache.set(symbol.id, entry);
      await writeCache(entry);
      batch.push(entry);
    } catch {
      if (signal.aborted) return;
      const previous = cache.get(symbol.id);
      const previousIsCurrent = hasCurrentMonthlyVolumeRank(previous);
      const failed: MonthlyVolumeCacheEntry = {
        id: symbol.id,
        turnoverUsd: previousIsCurrent ? previous?.turnoverUsd : undefined,
        updatedAt: previousIsCurrent ? previous?.updatedAt ?? 0 : 0,
        retryAt: Date.now() + FAILED_RETRY_MS,
        algorithmVersion: RANKING_ALGORITHM_VERSION,
      };
      cache.set(symbol.id, failed);
      await writeCache(failed);
    }
    if (batch.length >= PUBLISH_EVERY) {
      publishRankings(batch);
      batch = [];
    }
    await delay(REQUEST_GAP_MS, signal);
  };

  for (const symbol of priority) {
    await processPair(symbol);
    if (signal.aborted) return;
  }
  publishRankings(batch);
  batch = [];

  for (const symbol of remainder) {
    await processPair(symbol);
    if (signal.aborted) return;
  }
  publishRankings(batch);
}
