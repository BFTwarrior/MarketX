"use client";
import { atom, useAtomValue, type Getter, type Setter } from "jotai";
import { getDefaultStore } from "jotai";
import {
  createWatchlist as createRemoteWatchlist,
  setActiveWatchlist as setRemoteActiveWatchlist,
  updateWatchlist as updateRemoteWatchlist,
} from "@/services/api/resources/watchlistsApi";
import { type SectionInsertMode, type WatchlistSectionMoveTarget } from "./watchlistLayout";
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
import {
  type SortKey,
  type SortDir,
  type WatchlistList,
  type WatchlistSection,
  cleanSortKey,
  cleanSortDir,
  type RemoteWatchlist,
  remoteWatchlistToLocal,
  EMPTY_REMOTE_LIST,
  activeList,
  persist,
} from "./watchlistModel";
import {
  currentCatalogSet,
  sanitizeListsForCatalog,
  listLayoutChanged,
  syncSanitizedRemoteLayouts,
  replaceRemoteLayoutFromLocal,
} from "./watchlistRemoteLayout";
import {
  officialDefaultList,
  withBuiltInWatchlists,
  watchlistListsAtom,
  activeWatchlistIdAtom,
  watchlistSortKeyAtom,
  watchlistSortDirAtom,
  activeWatchlistAtom,
  watchlistSymbolsAtom,
  watchlistSectionsAtom,
  setActiveWatchlistAtom,
  hydrateWatchlistAtom,
} from "./watchlistState";

export { OFFICIAL_DEFAULT_LIST_ID, DEFAULT_LIST_ID } from "./watchlistSyncCore";
export type {
  SortKey, SortDir, WatchlistSection, WatchlistList, SymbolUpdate,
  AddSectionPayload, MoveSymbolPayload, MoveSectionPayload,
} from "./watchlistModel";
export { activeList, persist, updateActive } from "./watchlistModel";
export { replaceRemoteLayoutFromLocal } from "./watchlistRemoteLayout";
export {
  BINANCE_BTCUSDT_SYMBOL_ID,
  getWatchlistDisplayName,
  watchlistListsAtom,
  refreshPublicSpotWatchlistsAtom,
  activeWatchlistIdAtom,
  watchlistSortKeyAtom,
  watchlistSortDirAtom,
  activeWatchlistAtom,
  watchlistSymbolsAtom,
  replaceWatchlistSymbolsFromCatalogAtom,
  watchlistSectionsAtom,
  setActiveWatchlistAtom,
  hydrateWatchlistAtom,
} from "./watchlistState";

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
