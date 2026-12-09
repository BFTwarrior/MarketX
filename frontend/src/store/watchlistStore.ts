"use client";
import { atom, useAtomValue, type Getter, type Setter } from "jotai";
import { getDefaultStore } from "jotai";
import { backendSessionAtom } from "@/store/authStore";
import { reportFrontendError } from "@/services/feedback/errorReporter";
import {
  createWatchlist as createRemoteWatchlist,
  deleteWatchlist as deleteRemoteWatchlist,
  replaceWatchlistLayout as replaceRemoteWatchlistLayout,
  setActiveWatchlist as setRemoteActiveWatchlist,
  updateWatchlist as updateRemoteWatchlist,
  type BackendWatchlist,
} from "@/services/api/resources/watchlistsApi";
import {
  getAllMarketSymbols,
  getMarketSymbol,
  type PublicSpotProvider,
} from "@/services/market-data/symbols";
import { legacySymbolAliases } from "@/services/market-data/symbolAliases";
import { uid } from "@/utils/id";
import { translate, type AppLanguage } from "@/i18n/localization";
import {
  clampSectionIndex,
  createWatchlistSection,
  materializeDisplayedSymbolOrder,
  moveSectionInList,
  moveDisplayedSymbolRelativeInList,
  moveSymbolInList,
  moveSymbolToSectionInList,
  moveSymbolToUnsectionedStartInList,
  normalizeSectionTitle,
  removeSectionFromList,
  removeSymbolFromList,
  renameSectionInList,
  sanitizeListForCatalog,
  type SectionInsertMode,
  type SymbolDropEdge,
  type WatchlistSectionMoveTarget,
} from "./watchlistLayout";
import { WatchlistSyncQueue } from "./watchlistSyncQueue";
import { createRemoteWatchlistLayoutPayload } from "./watchlistPersistence";
import {
  DEFAULT_LIST_ID,
  OFFICIAL_DEFAULT_LIST_ID,
  isServerWatchlistId,
  runRemoteSync,
} from "./watchlistSyncCore";
import {
  addWatchlistSectionAtom,
  moveWatchlistSectionAtom,
  moveWatchlistSymbolAtom,
  removeWatchlistSectionAtom,
  renameWatchlistSectionAtom,
  setWatchlistSortAtom,
} from "./watchlistSections";
import {
  addWatchlistSymbolAtom,
  clearWatchlistAtom,
  copyWatchlistAtom,
  createWatchlistAtom,
  removeWatchlistAtom,
  removeWatchlistSymbolAtom,
  renameWatchlistAtom,
  setWatchlistSharedAtom,
} from "./watchlistListActions";

export type SortKey =
  | "manual"
  | "symbol"
  | "price"
  | "change"
  | "changeAbs"
  | "volume";
export type SortDir = "asc" | "desc";

export interface WatchlistSection {
  id: string;
  title: string;
  /**
   * Symbol insertion index. This keeps sections stable without changing the
   * public `watchlistSymbolsAtom` contract used by market-data subscriptions.
   */
  index: number;
}

export interface WatchlistList {
  id: string;
  name: string;
  symbols: string[];
  sections: WatchlistSection[];
  shared: boolean;
  sortKey: SortKey;
  sortDir: SortDir;
  builtIn?: true;
  /** Public exchange identity for the seeded exchange list menu icon. */
  provider?: PublicSpotProvider;
}

export type SymbolUpdate = string[] | ((prev: string[]) => string[]);
export type AddSectionPayload = string | { title: string; index?: number };
export type MoveSymbolPayload = {
  ticker: string;
  index?: number;
  mode?: SectionInsertMode;
  targetSectionId?: string;
  targetTicker?: string;
  edge?: SymbolDropEdge;
  displayedOrder?: readonly string[];
  unsectionedStart?: boolean;
};
export type MoveSectionPayload = {
  sectionId: string;
  target: WatchlistSectionMoveTarget;
  displayedOrder?: readonly string[];
};

/**
 * Id of the seeded list that mirrors what a fresh TradingView user sees.
 *
 * Re-exported from `watchlistSyncCore` so callers keep one import path; the
 * definition lives there because `isServerWatchlistId` needs it.
 */
export { OFFICIAL_DEFAULT_LIST_ID, DEFAULT_LIST_ID } from "./watchlistSyncCore";

/** The single symbol the official default list is seeded with. */
export const BINANCE_BTCUSDT_SYMBOL_ID = "BINANCE:BTCUSDT";
const remoteLayoutSyncQueue = new WatchlistSyncQueue();

const DEFAULT_LIST: WatchlistList = {
  id: DEFAULT_LIST_ID,
  name: "Watchlist",
  symbols: [],
  sections: [],
  shared: false,
  sortKey: "symbol",
  sortDir: "asc",
};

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
function officialDefaultList(): WatchlistList | null {
  if (
    process.env.NODE_ENV !== "development" ||
    getMarketSymbol(BINANCE_BTCUSDT_SYMBOL_ID)?.provider !== "binance"
  ) {
    return null;
  }
  return {
    id: OFFICIAL_DEFAULT_LIST_ID,
    name: "官方默认",
    symbols: [BINANCE_BTCUSDT_SYMBOL_ID],
    sections: [],
    shared: false,
    sortKey: "symbol",
    sortDir: "asc",
    builtIn: true,
  };
}

const PUBLIC_SPOT_EXCHANGES: ReadonlyArray<{
  provider: PublicSpotProvider;
  name: string;
}> = [
  { provider: "binance", name: "Binance" },
  { provider: "okx", name: "OKX" },
  { provider: "bybit", name: "Bybit" },
  { provider: "bitget", name: "Bitget" },
];
const PUBLIC_SPOT_WATCHLIST_IDS = new Set(
  PUBLIC_SPOT_EXCHANGES.map(({ provider }) => "builtin:" + provider + "-spot"),
);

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

function withBuiltInWatchlists(
  userLists: WatchlistList[],
  official = officialDefaultList(),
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

function cleanSortKey(input: unknown, fallback: SortKey = "symbol"): SortKey {
  return input === "manual" ||
    input === "symbol" ||
    input === "price" ||
    input === "change" ||
    input === "changeAbs" ||
    input === "volume"
    ? input
    : fallback;
}

function cleanSortDir(input: unknown, fallback: SortDir = "asc"): SortDir {
  return input === "desc" || input === "asc" ? input : fallback;
}

function cleanSymbols(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const symbols: string[] = [];
  for (const value of input) {
    if (typeof value !== "string") continue;
    const symbol = value.trim().toUpperCase();
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    symbols.push(symbol);
  }
  return symbols;
}

function cleanSections(input: unknown, symbolCount: number): WatchlistSection[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((section): WatchlistSection | null => {
      if (!section || typeof section !== "object") return null;
      const raw = section as Partial<WatchlistSection>;
      const title =
        typeof raw.title === "string" ? normalizeSectionTitle(raw.title) : "Section";
      const index =
        typeof raw.index === "number"
          ? clampSectionIndex(raw.index, symbolCount)
          : symbolCount;
      return {
        id: typeof raw.id === "string" && raw.id ? raw.id : uid("wl_section"),
        title,
        index,
      };
    })
    .filter((section): section is WatchlistSection => !!section)
    .sort((a, b) => a.index - b.index);
}

function normalizeList(input: unknown, fallback = DEFAULT_LIST): WatchlistList {
  if (!input || typeof input !== "object") return fallback;
  const raw = input as Partial<WatchlistList>;
  const symbols = cleanSymbols(raw.symbols);
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : uid("wl"),
    name:
      typeof raw.name === "string" && raw.name.trim()
        ? raw.name.trim().slice(0, 40)
        : fallback.name,
    symbols,
    sections: cleanSections(raw.sections, symbols.length),
    shared: raw.shared === true,
    sortKey: cleanSortKey(raw.sortKey, fallback.sortKey),
    sortDir: cleanSortDir(raw.sortDir, fallback.sortDir),
  };
}

export function activeList(lists: WatchlistList[], activeId: string): WatchlistList {
  return lists.find((list) => list.id === activeId) ?? lists[0] ?? DEFAULT_LIST;
}

export function persist(lists: WatchlistList[], activeId: string): void {
  void lists;
  void activeId;
  // Watchlists are backend-owned. Jotai keeps only an in-memory optimistic cache
  // so browser localStorage cannot become a stale second source of truth.
}

export function updateActive(
  lists: WatchlistList[],
  activeId: string,
  updater: (list: WatchlistList) => WatchlistList,
): WatchlistList[] {
  const current = activeList(lists, activeId);
  if (current.builtIn) return lists;
  return lists.map((list) => (list.id === current.id ? updater(list) : list));
}

const INITIAL_WATCHLISTS = initialWatchlists();
const INITIAL_ACTIVE_WATCHLIST_ID =
  INITIAL_WATCHLISTS.find((list) => list.id === OFFICIAL_DEFAULT_LIST_ID)?.id ??
  DEFAULT_LIST_ID;

/** All watchlist lists owned by the user, in sidebar order. */
export const watchlistListsAtom = atom<WatchlistList[]>(INITIAL_WATCHLISTS);

/** Refreshes built-in exchange lists after the public instrument catalogs load. */
export const refreshPublicSpotWatchlistsAtom = atom(null, (get, set) => {
  const previous = get(watchlistListsAtom);
  const next = withBuiltInWatchlists(previous);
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

  runRemoteSync(get, set, "set active list", async () => {
    if (!isServerWatchlistId(nextActive)) return;
    await setRemoteActiveWatchlist(nextActive);
  });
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

type RemoteWatchlist = BackendWatchlist;

function remoteWatchlistToLocal(input: RemoteWatchlist): WatchlistList {
  const fallback: WatchlistList = {
    ...DEFAULT_LIST,
    id: input.id || uid("wl"),
    name: input.name || DEFAULT_LIST.name,
  };
  return normalizeList(
    {
      id: input.id,
      name: input.name,
      symbols: input.symbols ?? [],
      sections: input.sections ?? [],
      shared: input.shared === true,
      sortKey: input.sortKey,
      sortDir: input.sortDir,
    },
    fallback,
  );
}

const EMPTY_REMOTE_LIST: WatchlistList = {
  ...DEFAULT_LIST,
  symbols: [],
  sections: [],
};

function currentCatalogSet(): Set<string> {
  return new Set(getAllMarketSymbols().map((symbol) => symbol.id.toUpperCase()));
}

function sanitizeListsForCatalog(
  lists: WatchlistList[],
  catalogSymbols: ReadonlySet<string>,
): WatchlistList[] {
  return lists.map((list) =>
    sanitizeListForCatalog(list, catalogSymbols, legacySymbolAliases()),
  );
}

function listLayoutChanged(a: WatchlistList, b: WatchlistList): boolean {
  return (
    a.symbols.join("\0") !== b.symbols.join("\0") ||
    JSON.stringify(createRemoteWatchlistLayoutPayload(a).sections) !==
      JSON.stringify(createRemoteWatchlistLayoutPayload(b).sections)
  );
}

function syncSanitizedRemoteLayouts(
  get: Getter,
  set: Setter,
  previous: WatchlistList[],
  next: WatchlistList[],
  action: string,
): void {
  runRemoteSync(get, set, action, async () => {
    for (const list of next) {
      if (!isServerWatchlistId(list.id)) continue;
      const before = previous.find((item) => item.id === list.id);
      if (before && !listLayoutChanged(before, list)) continue;
      await replaceRemoteLayoutFromLocal(list);
    }
  });
}

export async function replaceRemoteLayoutFromLocal(list: WatchlistList): Promise<void> {
  if (!isServerWatchlistId(list.id)) return;
  const payload = createRemoteWatchlistLayoutPayload(list);
  await remoteLayoutSyncQueue.enqueue(list.id, () =>
    replaceRemoteWatchlistLayout(list.id, payload).then(() => undefined),
  );
}

async function replaceLocalListWithRemote(
  get: Getter,
  set: Setter,
  localId: string,
  remote: RemoteWatchlist,
): Promise<WatchlistList | null> {
  const lists = get(watchlistListsAtom);
  const activeId = get(activeWatchlistIdAtom);
  const local = lists.find((list) => list.id === localId);
  if (!local) return null;

  const nextList: WatchlistList = {
    ...local,
    id: remote.id,
    name: remote.name || local.name,
    sortKey: cleanSortKey(remote.sortKey, local.sortKey),
    sortDir: cleanSortDir(remote.sortDir, local.sortDir),
  };
  const nextLists = lists.map((list) => (list.id === localId ? nextList : list));
  const nextActiveId = activeId === localId ? nextList.id : activeId;
  set(watchlistListsAtom, nextLists);
  set(activeWatchlistIdAtom, nextActiveId);
  if (nextActiveId === nextList.id) {
    set(watchlistSortKeyAtom, nextList.sortKey);
    set(watchlistSortDirAtom, nextList.sortDir);
  }
  persist(nextLists, nextActiveId);
  return nextList;
}

export async function createRemoteListFromLocal(
  get: Getter,
  set: Setter,
  localId: string,
  name: string,
): Promise<void> {
  const remote = await createRemoteWatchlist(name);
  const synced = await replaceLocalListWithRemote(get, set, localId, remote);
  if (!synced) return;
  await replaceRemoteLayoutFromLocal(synced);
  if (synced.sortKey !== "symbol" || synced.sortDir !== "asc") {
    await updateRemoteWatchlist(synced.id, {
      sortKey: synced.sortKey,
      sortDir: synced.sortDir,
    });
  }
  if (get(activeWatchlistIdAtom) === synced.id) {
    await setRemoteActiveWatchlist(synced.id);
  }
}

/**
 * Replaces local state with the list layout the server just pushed.
 *
 * Payload is untrusted: entries missing an `id` or `name` are dropped rather
 * than throwing, and ordering follows the server's `position` field. Symbols
 * unknown to the current catalog are then stripped, because rendering them
 * would produce permanently empty rows.
 *
 * An empty remote payload becomes one empty list instead of an empty array —
 * the sidebar needs at least one drop target.
 */
export const applyRemoteWatchlistsAtom = atom(
  null,
  (get, set, payload: unknown) => {
    if (!Array.isArray(payload)) return;

    const remoteLists = payload
      .filter((item): item is RemoteWatchlist => {
        return (
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as RemoteWatchlist).id === "string" &&
          typeof (item as RemoteWatchlist).name === "string"
        );
      })
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((item) => remoteWatchlistToLocal(item));

    const rawLists = remoteLists.length
      ? remoteLists
      : [EMPTY_REMOTE_LIST];
    const catalogSymbols = currentCatalogSet();
    const userLists = catalogSymbols.size
      ? sanitizeListsForCatalog(rawLists, catalogSymbols)
      : rawLists;
    const official = officialDefaultList();
    const lists = withBuiltInWatchlists(userLists, official);

    const previousActiveId = get(activeWatchlistIdAtom);
    const remoteActive = payload.find(
      (item): item is RemoteWatchlist =>
        Boolean(item) &&
        typeof item === "object" &&
        (item as RemoteWatchlist).active === true &&
        typeof (item as RemoteWatchlist).id === "string",
    );
    const requestedActiveId = remoteActive?.id ?? previousActiveId;
    const requestedActiveList = lists.find(
      (list) => list.id === requestedActiveId,
    );
    const activeId =
      official && !requestedActiveList?.symbols.length
        ? official.id
        : requestedActiveList?.id ?? lists[0].id;
    set(watchlistListsAtom, lists);
    set(activeWatchlistIdAtom, activeId);
    const nextActiveList = activeList(lists, activeId);
    set(watchlistSortKeyAtom, nextActiveList.sortKey);
    set(watchlistSortDirAtom, nextActiveList.sortDir);
    persist(lists, activeId);
    if (catalogSymbols.size) {
      syncSanitizedRemoteLayouts(
        get,
        set,
        rawLists,
        lists,
        "sanitize remote watchlist symbols",
      );
    }
  },
);

/**
 * Drops watchlist symbols that the catalog no longer knows about.
 *
 * Symbol ids are upper-cased before comparison because the catalog and the
 * stored lists disagree on case. An empty catalog argument is treated as "no
 * information yet" and returns early — otherwise a cold start would wipe every
 * symbol before the catalog finished loading.
 *
 * Skips the write entirely when nothing changed, so this can be dispatched on
 * every catalog refresh without producing remote sync churn.
 */
export const sanitizeWatchlistsForCatalogAtom = atom(
  null,
  (get, set, catalogSymbolIds: readonly string[] | ReadonlySet<string>) => {
    const catalogSymbols = new Set(
      [...catalogSymbolIds].map((symbol) => symbol.trim().toUpperCase()),
    );
    if (!catalogSymbols.size) return;

    const previous = get(watchlistListsAtom);
    const lists = sanitizeListsForCatalog(previous, catalogSymbols);
    if (lists.every((list, index) => !listLayoutChanged(previous[index], list))) {
      return;
    }

    const activeId = get(activeWatchlistIdAtom);
    set(watchlistListsAtom, lists);
    const nextActive = activeList(lists, activeId);
    set(watchlistSortKeyAtom, nextActive.sortKey);
    set(watchlistSortDirAtom, nextActive.sortDir);
    persist(lists, activeId);
    syncSanitizedRemoteLayouts(
      get,
      set,
      previous,
      lists,
      "sanitize catalog symbols",
    );
  },
);

/**
 * Section, ordering and sort atoms live in `watchlistSections.ts`.
 *
 * They are imported above because `watchlistCombinedAtom` reads them, and
 * re-exported here so every existing caller of `@/store/watchlistStore` keeps
 * working unchanged — the split is a pure move, not an API change.
 */
export {
  addWatchlistSectionAtom,
  moveWatchlistSectionAtom,
  moveWatchlistSymbolAtom,
  removeWatchlistSectionAtom,
  renameWatchlistSectionAtom,
  setWatchlistSortAtom,
};

/**
 * List lifecycle atoms live in `watchlistListActions.ts`.
 *
 * Same arrangement as the section atoms above: imported for
 * `watchlistCombinedAtom`, re-exported so callers keep a single import path.
 */
export {
  addWatchlistSymbolAtom,
  clearWatchlistAtom,
  copyWatchlistAtom,
  createWatchlistAtom,
  removeWatchlistAtom,
  removeWatchlistSymbolAtom,
  renameWatchlistAtom,
  setWatchlistSharedAtom,
};

interface WatchlistState {
  lists: WatchlistList[];
  activeList: WatchlistList;
  symbols: string[];
  sections: WatchlistSection[];
  sortKey: SortKey;
  sortDir: SortDir;
}

export interface WatchlistActions {
  add: (ticker: string) => void;
  remove: (ticker: string) => void;
  rename: (name: string) => void;
  setShared: (shared?: boolean) => void;
  copy: () => void;
  create: (name?: string) => void;
  setActive: (listId: string) => void;
  removeList: (listId: string) => void;
  clear: () => void;
  addSection: (title: string, index?: number) => void;
  renameSection: (sectionId: string, title: string) => void;
  removeSection: (sectionId: string) => void;
  moveSection: (sectionId: string, target: WatchlistSectionMoveTarget) => void;
  moveSymbol: (
    ticker: string,
    index: number,
    mode?: SectionInsertMode,
    targetSectionId?: string,
    unsectionedStart?: boolean,
  ) => void;
  setSort: (key: SortKey) => void;
  hydrate: () => void;
}

type WatchlistStoreInterface = WatchlistState & WatchlistActions;

const watchlistStateAtom = atom<WatchlistState>((get) => ({
  lists: get(watchlistListsAtom),
  activeList: get(activeWatchlistAtom),
  symbols: get(watchlistSymbolsAtom),
  sections: get(watchlistSectionsAtom),
  sortKey: get(watchlistSortKeyAtom),
  sortDir: get(watchlistSortDirAtom),
}));

const watchlistCombinedAtom = atom<WatchlistStoreInterface>((get) => {
  const state = get(watchlistStateAtom);
  const store = getDefaultStore();
  return {
    ...state,
    add: (ticker) => store.set(addWatchlistSymbolAtom, ticker),
    remove: (ticker) => store.set(removeWatchlistSymbolAtom, ticker),
    rename: (name) => store.set(renameWatchlistAtom, name),
    setShared: (shared) => store.set(setWatchlistSharedAtom, shared),
    copy: () => store.set(copyWatchlistAtom),
    create: (name) => store.set(createWatchlistAtom, name),
    setActive: (listId) => store.set(setActiveWatchlistAtom, listId),
    removeList: (listId) => store.set(removeWatchlistAtom, listId),
    clear: () => store.set(clearWatchlistAtom),
    addSection: (title, index) =>
      store.set(addWatchlistSectionAtom, { title, index }),
    renameSection: (sectionId, title) =>
      store.set(renameWatchlistSectionAtom, sectionId, title),
    removeSection: (sectionId) => store.set(removeWatchlistSectionAtom, sectionId),
    moveSection: (sectionId, target) =>
      store.set(moveWatchlistSectionAtom, { sectionId, target }),
    moveSymbol: (ticker, index, mode, targetSectionId, unsectionedStart) =>
      store.set(moveWatchlistSymbolAtom, {
        ticker,
        index,
        mode,
        targetSectionId,
        unsectionedStart,
      }),
    setSort: (key) => store.set(setWatchlistSortAtom, key),
    hydrate: () => store.set(hydrateWatchlistAtom),
  };
});

/**
 * Subscribes to the watchlist store.
 *
 * Two shapes: with no selector it returns the whole state object, the form the
 * sidebar uses; with a selector it returns just the derived slice, letting the
 * caller avoid re-rendering on unrelated changes.
 */
export function useWatchlistStore(): WatchlistStoreInterface;
export function useWatchlistStore<T>(
  selector: (state: WatchlistStoreInterface) => T,
): T;
export function useWatchlistStore<T>(
  selector?: (state: WatchlistStoreInterface) => T,
): WatchlistStoreInterface | T {
  const combined = useAtomValue(watchlistCombinedAtom);
  if (!selector) return combined;
  return selector(combined);
}

/**
 * Reads the watchlist state outside React.
 *
 * Uses the default jotai store, so it only reflects state that was written
 * through the same store — the imperative paths here all use it, which is what
 * makes non-React callers such as the keyboard handler work.
 */
export function getWatchlistState(): WatchlistStoreInterface {
  return getDefaultStore().get(watchlistCombinedAtom);
}
