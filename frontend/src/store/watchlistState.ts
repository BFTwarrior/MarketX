"use client";
import { atom } from "jotai";
import { queueRemoteActiveList } from "./watchlistActiveSync";
import {
  getAllMarketSymbols,
  getMarketSymbol,
  type PublicSpotProvider,
} from "@/services/market-data/symbols";
import { translate, type AppLanguage } from "@/i18n/localization";
import {
  DEFAULT_LIST_ID,
  OFFICIAL_DEFAULT_LIST_ID,
  isServerWatchlistId,
  runRemoteSync,
} from "./watchlistSyncCore";
import {
  type SortKey,
  type SortDir,
  type WatchlistList,
  type SymbolUpdate,
  DEFAULT_LIST,
  cleanSymbols,
  activeList,
  persist,
  updateActive,
} from "./watchlistModel";
import { replaceRemoteLayoutFromLocal } from "./watchlistRemoteLayout";

/** Existence of this symbol gates the development-only official default. */
export const BINANCE_BTCUSDT_SYMBOL_ID = "BINANCE:BTCUSDT";
/**
 * Popular pairs shown in the official default list, six per exchange.
 *
 * The ids follow each exchange's own naming (OKX separates base and quote with
 * a dash). Symbols the catalog does not know yet are skipped at seed time and
 * appear on the next refresh once their exchange catalog has loaded.
 */
export const OFFICIAL_DEFAULT_PAIRS: Readonly<Record<PublicSpotProvider, readonly string[]>> = {
  binance: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "DOGEUSDT", "BNBUSDT"],
  okx: ["BTC-USDT", "ETH-USDT", "SOL-USDT", "XRP-USDT", "DOGE-USDT", "BNB-USDT"],
  bybit: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "DOGEUSDT", "BNBUSDT"],
  bitget: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "DOGEUSDT", "BNBUSDT"],
  gate: ["BTC_USDT", "ETH_USDT", "SOL_USDT", "XRP_USDT", "DOGE_USDT", "BNB_USDT"],
};

/**
 * Exchanges that get a built-in list and a heading in the official default.
 *
 * Bybit is omitted: its public API is region-blocked on this network, so its
 * section could never show a price. Gate replaces it.
 */
const PUBLIC_SPOT_EXCHANGES: ReadonlyArray<{
  provider: PublicSpotProvider;
  name: string;
}> = [
  { provider: "binance", name: "Binance" },
  { provider: "okx", name: "OKX" },
  { provider: "bitget", name: "Bitget" },
  { provider: "gate", name: "Gate" },
];
const PUBLIC_SPOT_WATCHLIST_IDS = new Set(
  PUBLIC_SPOT_EXCHANGES.map(({ provider }) => "builtin:" + provider + "-spot"),
);

interface OfficialDefaultShape {
  symbols: string[];
  sections: WatchlistList["sections"];
}

/**
 * Builds the official default's symbols and one heading per exchange.
 *
 * Each exchange heading is anchored at the number of symbols before its group,
 * so the projection renders "Binance" above the six Binance pairs, then "OKX"
 * above the OKX pairs, and so on. An exchange whose catalog is unavailable
 * (Bybit is region-blocked on some networks) contributes no heading instead of
 * an empty one.
 */
function officialDefaultShape(): OfficialDefaultShape {
  const symbols: string[] = [];
  const sections: WatchlistList["sections"] = [];
  for (const { provider, name } of PUBLIC_SPOT_EXCHANGES) {
    const start = symbols.length;
    for (const pair of OFFICIAL_DEFAULT_PAIRS[provider]) {
      const id = `${provider.toUpperCase()}:${pair}`;
      if (!getMarketSymbol(id)) continue;
      if (!symbols.includes(id)) symbols.push(id);
    }
    if (symbols.length > start) {
      sections.push({
        id: `official-section-${provider}`,
        title: name,
        index: start,
      });
    }
  }
  return { symbols, sections };
}

function sameOfficialShape(
  list: WatchlistList,
  shape: OfficialDefaultShape,
): boolean {
  return (
    list.symbols.length === shape.symbols.length &&
    list.symbols.every((symbol, index) => symbol === shape.symbols[index]) &&
    list.sections.length === shape.sections.length &&
    list.sections.every(
      (section, index) =>
        section.title === shape.sections[index]?.title &&
        section.index === shape.sections[index]?.index,
    )
  );
}

/**
 * Returns the official default list, re-seeding it only while untouched.
 *
 * Called from the catalog refresh and the remote-layout apply path. When the
 * user has added or removed a pair the existing list wins, so a later refresh
 * cannot resurrect removed rows or drop added ones.
 */
export const reconciledOfficialListAtom = atom(
  null,
  (get, set, lists: WatchlistList[]): WatchlistList | null => {
    const existing = lists.find((list) => list.id === OFFICIAL_DEFAULT_LIST_ID);
    // Snapshot before recomputing, since the new seed replaces it below.
    const previousShape = get(officialSeedShapeAtom);
    const seeded = officialDefaultList();
    set(officialSeedShapeAtom, seeded ? officialDefaultShape() : null);
    if (!seeded) return existing ?? null;
    if (!existing) return seeded;
    const untouched =
      previousShape !== null && sameOfficialShape(existing, previousShape);
    return untouched ? seeded : existing;
  },
);


/**
 * Builds the seeded list used for local development only, or `null` outside it.
 *
 * Two gates: `NODE_ENV` must be `development`, and the Binance provider must be
 * registered for BTCUSDT. The second gate exists because the default list would
 * otherwise render an empty row in builds where that provider is stripped.
 *
 * Note: the `name` here is a Chinese literal, intentionally — it is a dev-only
 * seed and `getWatchlistDisplayName` overrides it with a translated label.
 */
export function officialDefaultList(): WatchlistList | null {
  if (
    process.env.NODE_ENV !== "development" ||
    getMarketSymbol(BINANCE_BTCUSDT_SYMBOL_ID)?.provider !== "binance"
  ) {
    return null;
  }
  const shape = officialDefaultShape();
  return {
    id: OFFICIAL_DEFAULT_LIST_ID,
    name: "官方默认",
    symbols: shape.symbols,
    sections: shape.sections,
    shared: false,
    sortKey: "symbol",
    sortDir: "asc",
    builtIn: true,
  };
}

function publicSpotWatchlists(): WatchlistList[] {
  const symbols = getAllMarketSymbols();
  return PUBLIC_SPOT_EXCHANGES.map(({ provider, name }) => ({
    id: "builtin:" + provider + "-spot",
    name,
    symbols: symbols
      .filter((symbol) => symbol.provider === provider)
      .map((symbol) => symbol.id),
    sections: [],
    shared: false,
    sortKey: "volume",
    sortDir: "desc",
    builtIn: true,
    provider,
  }));
}

/**
 * Built-in lists followed by the user's own lists.
 *
 * `official` defaults to a freshly seeded official default; callers that hold a
 * reconciled one (the catalog refresh, the remote-layout apply) pass it in so a
 * user-edited list is not re-seeded.
 */
export function withBuiltInWatchlists(
  userLists: WatchlistList[],
  official: WatchlistList | null = officialDefaultList(),
): WatchlistList[] {
  return [
    ...(official ? [official] : []),
    ...publicSpotWatchlists(),
    ...userLists.filter(
      (list) =>
        list.id !== OFFICIAL_DEFAULT_LIST_ID &&
        !PUBLIC_SPOT_WATCHLIST_IDS.has(list.id),
    ),
  ];
}

/**
 * Display label for a list.
 *
 * The seeded list stores a literal name, so its label has to be resolved at
 * render time to follow the active language; user-created lists keep the name
 * the user typed and are returned untouched.
 */
export function getWatchlistDisplayName(
  list: WatchlistList,
  language: AppLanguage,
): string {
  return list.id === OFFICIAL_DEFAULT_LIST_ID
    ? translate(language, "watchlist.officialDefault")
    : list.name;
}

function initialWatchlists(): WatchlistList[] {
  return withBuiltInWatchlists([DEFAULT_LIST]);
}

const INITIAL_WATCHLISTS = initialWatchlists();
const INITIAL_ACTIVE_WATCHLIST_ID =
  INITIAL_WATCHLISTS.find((list) => list.id === OFFICIAL_DEFAULT_LIST_ID)?.id ??
  DEFAULT_LIST_ID;

/**
 * Snapshot of the shape the very first official default was seeded with.
 *
 * `officialSeedShapeAtom` starts from this value so the initial list counts as
 * untouched: a later catalog refresh is then allowed to expand it. Without it
 * the first refresh would see "no snapshot" and treat the seeded list as a
 * user edit, freezing it at whatever the catalog knew at module init.
 */
const INITIAL_OFFICIAL_SHAPE: OfficialDefaultShape | null =
  INITIAL_WATCHLISTS.some((list) => list.id === OFFICIAL_DEFAULT_LIST_ID)
    ? {
        symbols:
          INITIAL_WATCHLISTS.find((list) => list.id === OFFICIAL_DEFAULT_LIST_ID)
            ?.symbols ?? [],
        sections:
          INITIAL_WATCHLISTS.find((list) => list.id === OFFICIAL_DEFAULT_LIST_ID)
            ?.sections ?? [],
      }
    : null;

/** All watchlist lists owned by the user, in sidebar order. */
export const watchlistListsAtom = atom<WatchlistList[]>(INITIAL_WATCHLISTS);

/**
 * Last shape the official default was seeded with, per store.
 *
 * The seed is computed from whatever catalog is loaded at the time, so it grows
 * as exchange catalogs arrive. Comparing the live list against this snapshot
 * tells us whether the user has edited it: only an untouched list is re-seeded,
 * otherwise their additions and removals would be silently discarded. Keeping
 * it as an atom (rather than a module variable) gives every jotai store its own
 * snapshot, so tests, HMR and extra windows cannot observe each other's state.
 */
const officialSeedShapeAtom = atom<OfficialDefaultShape | null>(
  INITIAL_OFFICIAL_SHAPE,
);

/** Refreshes built-in exchange lists after the public instrument catalogs load. */
export const refreshPublicSpotWatchlistsAtom = atom(null, (get, set) => {
  const previous = get(watchlistListsAtom);
  const official = set(reconciledOfficialListAtom, previous);
  const next = withBuiltInWatchlists(previous, official);
  const unchanged =
    previous.length === next.length &&
    next.every((list, index) => {
      const before = previous[index];
      return (
        before !== undefined &&
        before.id === list.id &&
        before.name === list.name &&
        before.symbols.length === list.symbols.length &&
        before.symbols.every((symbol, symbolIndex) => symbol === list.symbols[symbolIndex])
      );
    });
  if (!unchanged) set(watchlistListsAtom, next);
});

/** Id of the list currently shown in the sidebar. */
export const activeWatchlistIdAtom = atom<string>(INITIAL_ACTIVE_WATCHLIST_ID);

/** Column the sidebar is sorted by. Persisted per list, not globally. */
export const watchlistSortKeyAtom = atom<SortKey>("symbol");

/** Sort direction paired with `watchlistSortKeyAtom`. */
export const watchlistSortDirAtom = atom<SortDir>("asc");

/**
 * The active list object, derived from the id.
 *
 * Falls back to the first list when the id no longer matches anything, so
 * callers can rely on getting a non-null list without guarding.
 */
export const activeWatchlistAtom = atom((get) =>
  activeList(get(watchlistListsAtom), get(activeWatchlistIdAtom)),
);

/**
 * Symbols of the active list. Writable so drag-reorder can update in place.
 *
 * Writing does three things beyond replacing the symbols: it drops any section
 * header anchored past the new length (otherwise a header would float over an
 * empty area), persists locally, and queues a remote layout sync.
 */
export const watchlistSymbolsAtom = atom(
  (get) => get(activeWatchlistAtom).symbols,
  (get, set, update: SymbolUpdate) => {
    const activeId = get(activeWatchlistIdAtom);
    const current = get(activeWatchlistAtom);
    const nextSymbols = cleanSymbols(
      typeof update === "function" ? update(current.symbols) : update,
    );
    const lists = updateActive(get(watchlistListsAtom), activeId, (list) => ({
      ...list,
      symbols: nextSymbols,
      sections: list.sections.filter((section) => section.index <= nextSymbols.length),
    }));
    set(watchlistListsAtom, lists);
    persist(lists, activeId);
    const nextList = activeList(lists, activeId);

    runRemoteSync(get, set, "set symbols", async () => {
      await replaceRemoteLayoutFromLocal(nextList);
    });
  },
);

/**
 * Removed catalog-based symbol replacement, kept as a no-op for callers.
 *
 * Watchlist membership is server-owned now; an MT5 catalog refresh must not
 * overwrite what the user chose. The atom stays exported so existing dispatch
 * sites keep type-checking while they are migrated away.
 */
export const replaceWatchlistSymbolsFromCatalogAtom = atom(
  null,
  () => {
    // Deprecated: watchlist symbols are server-owned. MT5 catalog refreshes must
    // not overwrite user watchlists.
  },
);

/** Section headers of the active list. Read-only; edits go through the symbol writer. */
export const watchlistSectionsAtom = atom(
  (get) => get(activeWatchlistAtom).sections,
);

/**
 * Switches the active list.
 *
 * An unknown id leaves the current selection intact instead of throwing, which
 * happens naturally when a list is deleted in another tab. The per-list sort
 * state is restored on switch because sort is stored per list.
 */
export const setActiveWatchlistAtom = atom(null, (get, set, listId: string) => {
  const lists = get(watchlistListsAtom);
  const nextActive = lists.some((list) => list.id === listId)
    ? listId
    : activeList(lists, get(activeWatchlistIdAtom)).id;
  set(activeWatchlistIdAtom, nextActive);
  const nextList = activeList(lists, nextActive);
  set(watchlistSortKeyAtom, nextList.sortKey);
  set(watchlistSortDirAtom, nextList.sortDir);
  persist(lists, nextActive);

  queueRemoteActiveList(get, set, nextActive);
});

/**
 * Resets the store to freshly seeded state.
 *
 * Deliberately synchronous rather than reading persisted storage: the caller
 * has already resolved what the initial lists should be, and this atom is also
 * the recovery path when persisted data turns out to be unusable.
 */
export const hydrateWatchlistAtom = atom(null, (_get, set) => {
  const lists = initialWatchlists();
  const active = activeList(lists, lists[0]?.id ?? DEFAULT_LIST_ID);
  set(watchlistListsAtom, lists);
  set(activeWatchlistIdAtom, active.id);
  set(watchlistSortKeyAtom, active.sortKey);
  set(watchlistSortDirAtom, active.sortDir);
});
