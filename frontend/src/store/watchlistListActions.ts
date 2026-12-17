"use client";

/**
 * List lifecycle operations for the watchlist store.
 *
 * Split out of `watchlistStore.ts` so that module keeps only state definitions
 * and derived atoms. This file owns every operation that creates, renames or
 * destroys a whole list, as opposed to operations on the symbols inside one.
 *
 * Dependency direction is one-way: this module imports state and helpers from
 * `watchlistStore`, and the store only re-exports these atoms for its callers.
 * The cyclic-looking import is safe because every atom body runs lazily inside
 * `(get, set, ...)`, so neither module consumes the other's values while the
 * modules are being evaluated.
 */

import { atom } from "jotai";
import {
  OFFICIAL_DEFAULT_LIST_ID,
  activeList,
  activeWatchlistAtom,
  activeWatchlistIdAtom,
  createRemoteListFromLocal,
  persist,
  replaceRemoteLayoutFromLocal,
  updateActive,
  watchlistListsAtom,
  watchlistSortDirAtom,
  watchlistSortKeyAtom,
  watchlistSymbolsAtom,
  type WatchlistList,
} from "./watchlistStore";
import { isServerWatchlistId, runRemoteSync } from "./watchlistSyncCore";
import { removeSymbolFromList } from "./watchlistLayout";
import { queueRemoteActiveList } from "./watchlistActiveSync";
import { getMarketSymbol } from "@/services/market-data/symbols";
import {
  deleteWatchlist as deleteRemoteWatchlist,
  updateWatchlist as updateRemoteWatchlist,
} from "@/services/api/resources/watchlistsApi";
import { uid } from "@/utils/id";

/**
 * Whether a list refuses symbol edits from the UI.
 *
 * Built-in lists are read-only, except the official default: its exchange
 * pairs can be added and removed, while its structure (name, sections,
 * clearing, deletion) stays locked.
 */
export function isSymbolEditingLocked(list: WatchlistList): boolean {
  return Boolean(list.builtIn) && list.id !== OFFICIAL_DEFAULT_LIST_ID;
}

/**
 * Applies a symbol edit to the active list.
 *
 * `updateActive` refuses built-in lists. The official default is the one
 * exception: its exchange pairs may be added and removed, while every other
 * built-in list stays read-only. Renaming, sections, clearing and deletion do
 * not go through this helper, so they remain refused for it.
 */
function updateActiveSymbols(
  lists: WatchlistList[],
  activeId: string,
  updater: (list: WatchlistList) => WatchlistList,
): WatchlistList[] {
  const current = activeList(lists, activeId);
  if (current.builtIn && current.id !== OFFICIAL_DEFAULT_LIST_ID) return lists;
  return lists.map((list) => (list.id === current.id ? updater(list) : list));
}

/**
 * Appends a symbol to the active list.
 *
 * Input is normalised to upper case, and the symbol must exist in the catalog —
 * an unknown ticker is silently ignored rather than added as a broken row.
 * Adding a duplicate is a no-op so the remote sync is not triggered twice.
 */
export const addWatchlistSymbolAtom = atom(null, (get, set, ticker: string) => {
  const symbol = ticker.trim().toUpperCase();
  if (!getMarketSymbol(symbol)) return;
  const symbols = get(watchlistSymbolsAtom);
  if (symbols.includes(symbol)) return;
  const activeId = get(activeWatchlistIdAtom);
  const lists = updateActiveSymbols(get(watchlistListsAtom), activeId, (list) => ({
    ...list,
    symbols: [...list.symbols, symbol],
  }));
  set(watchlistListsAtom, lists);
  persist(lists, activeId);
  const nextList = activeList(lists, activeId);

  runRemoteSync(get, set, "add symbol", async () => {
    await replaceRemoteLayoutFromLocal(nextList);
  });
});

/**
 * Removes a symbol from the active list.
 *
 * Skip conditions are deliberate: an absent symbol is a no-op, so a double
 * click or a stale row cannot trigger two remote writes. Section headers are
 * re-anchored by `removeSymbolFromList`, otherwise a header would end up
 * pointing past the end of the shortened list.
 */
export const removeWatchlistSymbolAtom = atom(
  null,
  (get, set, ticker: string) => {
    const symbol = ticker.trim().toUpperCase();
    const current = get(activeWatchlistAtom);
    if (!current.symbols.includes(symbol)) return;
    const activeId = get(activeWatchlistIdAtom);
    const lists = updateActiveSymbols(get(watchlistListsAtom), activeId, (list) =>
      removeSymbolFromList(list, symbol),
    );
    set(watchlistListsAtom, lists);
    persist(lists, activeId);
    const nextList = activeList(lists, activeId);

    runRemoteSync(get, set, "remove symbol", async () => {
      await replaceRemoteLayoutFromLocal(nextList);
    });
  },
);

/**
 * Renames the active list.
 *
 * The name is trimmed and truncated to 40 characters — the sidebar row has no
 * truncation of its own, so an overlong name would push the controls out of
 * view. An empty name after trimming is rejected rather than applied, since a
 * blank row cannot be clicked.
 */
export const renameWatchlistAtom = atom(null, (get, set, name: string) => {
  const nextName = name.trim().slice(0, 40);
  if (!nextName) return;
  const current = get(activeWatchlistAtom);
  const activeId = get(activeWatchlistIdAtom);
  const lists = updateActive(get(watchlistListsAtom), activeId, (list) => ({
    ...list,
    name: nextName,
  }));
  set(watchlistListsAtom, lists);
  persist(lists, activeId);

  runRemoteSync(get, set, "rename list", async () => {
    if (!isServerWatchlistId(current.id)) return;
    await updateRemoteWatchlist(current.id, { name: nextName });
  });
});

/**
 * Toggles whether the active list is shared with a link.
 *
 * Omitting the argument flips the current value, which is what the toolbar
 * button needs; passing a boolean sets it explicitly for restore paths. Only
 * server-backed lists get a remote call — a local-only list has nothing to
 * share yet.
 */
export const setWatchlistSharedAtom = atom(
  null,
  (get, set, shared?: boolean) => {
    const activeId = get(activeWatchlistIdAtom);
    const current = get(activeWatchlistAtom);
    const nextShared = shared ?? !current.shared;
    const lists = updateActive(get(watchlistListsAtom), activeId, (list) => ({
      ...list,
      shared: nextShared,
    }));
    set(watchlistListsAtom, lists);
    persist(lists, activeId);

    runRemoteSync(get, set, "set shared", async () => {
      if (!isServerWatchlistId(current.id)) return;
      await updateRemoteWatchlist(current.id, { shared: nextShared });
    });
  },
);

/**
 * Duplicates the active list and switches to the copy.
 *
 * Section ids are regenerated so the copy's headers do not collide with the
 * original's when both are rendered. `builtIn` is cleared and `shared` reset,
 * because a copy is a user-owned list even when its source was neither.
 */
export const copyWatchlistAtom = atom(null, (get, set) => {
  const current = get(activeWatchlistAtom);
  const copy: WatchlistList = {
    ...current,
    builtIn: undefined,
    id: uid("wl"),
    name: `${current.name} copy`.slice(0, 40),
    shared: false,
    sortKey: current.sortKey,
    sortDir: current.sortDir,
    sections: current.sections.map((section) => ({
      ...section,
      id: uid("wl_section"),
    })),
  };
  const lists = [...get(watchlistListsAtom), copy];
  set(watchlistListsAtom, lists);
  set(activeWatchlistIdAtom, copy.id);
  set(watchlistSortKeyAtom, copy.sortKey);
  set(watchlistSortDirAtom, copy.sortDir);
  persist(lists, copy.id);

  runRemoteSync(get, set, "copy list", async () => {
    await createRemoteListFromLocal(get, set, copy.id, copy.name);
  });
});

/**
 * Creates an empty list and switches to it.
 *
 * Falls back to a literal placeholder name when none is given, because an empty
 * label renders an unclickable row in the sidebar.
 */
export const createWatchlistAtom = atom(null, (get, set, name?: string) => {
  const list: WatchlistList = {
    id: uid("wl"),
    name: (name?.trim() || "Untitled list").slice(0, 40),
    symbols: [],
    sections: [],
    shared: false,
    sortKey: "symbol",
    sortDir: "asc",
  };
  const lists = [...get(watchlistListsAtom), list];
  set(watchlistListsAtom, lists);
  set(activeWatchlistIdAtom, list.id);
  set(watchlistSortKeyAtom, list.sortKey);
  set(watchlistSortDirAtom, list.sortDir);
  persist(lists, list.id);

  runRemoteSync(get, set, "create list", async () => {
    await createRemoteListFromLocal(get, set, list.id, list.name);
  });
});

/**
 * Deletes a list and moves the selection to a neighbour.
 *
 * Refuses in two cases: the last remaining list (the sidebar must always have
 * one drop target) and built-in lists. When the deleted list was active, the
 * neighbour at the same index is chosen, clamped to the new length so deleting
 * the tail does not leave the selection out of range.
 */
export const removeWatchlistAtom = atom(null, (get, set, listId: string) => {
  const lists = get(watchlistListsAtom);
  if (lists.length <= 1) return;
  const target = lists.find((list) => list.id === listId);
  if (!target || target.builtIn) return;

  const targetIndex = lists.findIndex((list) => list.id === listId);
  const nextLists = lists.filter((list) => list.id !== listId);
  const currentActiveId = get(activeWatchlistIdAtom);
  const fallbackIndex = Math.min(targetIndex, nextLists.length - 1);
  const nextActiveId =
    currentActiveId === listId
      ? nextLists[Math.max(0, fallbackIndex)].id
      : currentActiveId;

  set(watchlistListsAtom, nextLists);
  set(activeWatchlistIdAtom, nextActiveId);
  const nextActiveList = activeList(nextLists, nextActiveId);
  set(watchlistSortKeyAtom, nextActiveList.sortKey);
  set(watchlistSortDirAtom, nextActiveList.sortDir);
  persist(nextLists, nextActiveId);

  runRemoteSync(get, set, "delete list", async () => {
    if (!isServerWatchlistId(target.id)) return;
    await deleteRemoteWatchlist(target.id);
    queueRemoteActiveList(get, set, nextActiveId);
  });
});

/**
 * Empties the active list of both symbols and section headers.
 *
 * Sections are cleared alongside the symbols on purpose: a header with no rows
 * under it renders as a stray divider with nothing to group.
 */
export const clearWatchlistAtom = atom(null, (get, set) => {
  const activeId = get(activeWatchlistIdAtom);
  // The official default keeps its seeded exchange pairs; clearing it is a
  // no-op like deleting it.
  if (get(activeWatchlistAtom).builtIn) return;
  const lists = updateActive(get(watchlistListsAtom), activeId, (list) => ({
    ...list,
    symbols: [],
    sections: [],
  }));
  set(watchlistListsAtom, lists);
  persist(lists, activeId);
  const nextList = activeList(lists, activeId);

  runRemoteSync(get, set, "clear list", async () => {
    await replaceRemoteLayoutFromLocal(nextList);
  });
});
