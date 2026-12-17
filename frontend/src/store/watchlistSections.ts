"use client";

/**
 * Section and sort operations for the watchlist store.
 *
 * Split out of `watchlistStore.ts` to keep each module to one concern: this file
 * owns everything about *ordering* — section headers, manual drag placement, and
 * the sort column — while list lifecycle (create/rename/delete) stays in the
 * store module.
 *
 * Dependency direction is one-way on purpose: this module imports state and
 * helpers from `watchlistStore`, and `watchlistStore` only re-exports these atoms
 * for its callers. The cyclic-looking import is safe because every atom body runs
 * lazily inside `(get) => ...` / `(get, set, ...)`, so neither module consumes the
 * other's values at module-evaluation time.
 */

import { atom } from "jotai";
import {
  activeList,
  activeWatchlistAtom,
  activeWatchlistIdAtom,
  persist,
  replaceRemoteLayoutFromLocal,
  updateActive,
  watchlistListsAtom,
  watchlistSortDirAtom,
  watchlistSortKeyAtom,
  type AddSectionPayload,
  type MoveSectionPayload,
  type MoveSymbolPayload,
  type SortDir,
  type SortKey,
  type WatchlistList,
} from "./watchlistStore";
import { OFFICIAL_DEFAULT_LIST_ID, isServerWatchlistId, runRemoteSync } from "./watchlistSyncCore";
import { updateWatchlist as updateRemoteWatchlist } from "@/services/api/resources/watchlistsApi";
import {
  clampSectionIndex,
  createWatchlistSection,
  materializeDisplayedSymbolOrder,
  moveDisplayedSymbolRelativeInList,
  moveSectionInList,
  moveSymbolInList,
  moveSymbolToSectionInList,
  moveSymbolToUnsectionedStartInList,
  normalizeSectionTitle,
  removeSectionFromList,
  renameSectionInList,
} from "./watchlistLayout";

/**
 * Inserts a section header into the active list.
 *
 * Accepts either a bare title (appended at the end) or a payload carrying an
 * explicit drop index. The index is clamped to the current symbol count so a
 * header can never float below the last row, and a title that normalises to
 * empty is rejected rather than creating an unlabelled divider.
 */
export const addWatchlistSectionAtom = atom(
  null,
  (get, set, payload: AddSectionPayload) => {
    const title = typeof payload === "string" ? payload : payload.title;
    const label = normalizeSectionTitle(title);
    if (!label) return;
    const activeId = get(activeWatchlistIdAtom);
    const current = get(activeWatchlistAtom);
    const requestedIndex =
      typeof payload === "string" ? undefined : payload.index;
    const index =
      typeof requestedIndex === "number" && Number.isFinite(requestedIndex)
        ? clampSectionIndex(requestedIndex, current.symbols.length)
        : current.symbols.length;
    const lists = updateActive(get(watchlistListsAtom), activeId, (list) => ({
      ...list,
      sections: [
        ...list.sections,
        createWatchlistSection(label, index, list.symbols.length),
      ],
    }));
    set(watchlistListsAtom, lists);
    persist(lists, activeId);
    const nextList = activeList(lists, activeId);

    runRemoteSync(get, set, "add section", async () => {
      await replaceRemoteLayoutFromLocal(nextList);
    });
  },
);

/** Renames a section header. The section keeps its position and id. */
export const renameWatchlistSectionAtom = atom(
  null,
  (get, set, sectionId: string, title: string) => {
    const activeId = get(activeWatchlistIdAtom);
    const lists = updateActive(get(watchlistListsAtom), activeId, (list) =>
      renameSectionInList(list, sectionId, title),
    );
    set(watchlistListsAtom, lists);
    persist(lists, activeId);
    const nextList = activeList(lists, activeId);

    runRemoteSync(get, set, "rename section", async () => {
      await replaceRemoteLayoutFromLocal(nextList);
    });
  },
);

/**
 * Removes a section header but keeps its symbols.
 *
 * A section is a divider, not a container — deleting it must never drop rows,
 * so `removeSectionFromList` merges the orphaned symbols back into the flow.
 */
export const removeWatchlistSectionAtom = atom(
  null,
  (get, set, sectionId: string) => {
    const activeId = get(activeWatchlistIdAtom);
    const lists = updateActive(get(watchlistListsAtom), activeId, (list) =>
      removeSectionFromList(list, sectionId),
    );
    set(watchlistListsAtom, lists);
    persist(lists, activeId);
    const nextList = activeList(lists, activeId);

    runRemoteSync(get, set, "remove section", async () => {
      await replaceRemoteLayoutFromLocal(nextList);
    });
  },
);

/**
 * Moves a symbol inside the active list.
 *
 * This atom owns the drag-and-drop algebra: the caller says where the row was
 * dropped (before/after a target, into a section, or at the unsectioned top)
 * and the four helpers below resolve it to a concrete index. Section headers
 * travel with the symbol they precede.
 *
 * Any move forces the sort to manual — otherwise the next re-sort would throw
 * away the order the user just expressed.
 */
/**
 * Resolves a drop payload to the moved list.
 *
 * Shared by user lists and the official default, which are the only lists whose
 * content can be rearranged.
 */
function moveSymbolInActiveList(
  list: WatchlistList,
  payload: MoveSymbolPayload,
): WatchlistList {
  const baseline = materializeDisplayedSymbolOrder(list, payload.displayedOrder);
  const moved = payload.unsectionedStart
    ? moveSymbolToUnsectionedStartInList(baseline, payload.ticker)
    : payload.targetSectionId
      ? moveSymbolToSectionInList(
          baseline,
          payload.ticker,
          payload.targetSectionId,
          payload.mode,
        )
      : payload.targetTicker && payload.edge
        ? moveDisplayedSymbolRelativeInList(
            list,
            payload.ticker,
            payload.targetTicker,
            payload.edge,
            payload.displayedOrder ?? list.symbols,
          )
        : moveSymbolInList(
            baseline,
            payload.ticker,
            payload.index ?? 0,
            payload.mode,
          );
  return { ...moved, sortKey: "manual", sortDir: "asc" };
}

export const moveWatchlistSymbolAtom = atom(
  null,
  (get, set, payload: MoveSymbolPayload) => {
    const activeId = get(activeWatchlistIdAtom);
    const currentList = get(activeWatchlistAtom);
    // Reordering is content editing, not list structure: TradingView lets the
    // official default's pairs be rearranged even though the list itself
    // cannot be renamed or deleted. Other built-in lists stay locked.
    if (currentList.builtIn && currentList.id !== OFFICIAL_DEFAULT_LIST_ID) return;
    const lists = get(watchlistListsAtom).map((list) =>
      list.id === currentList.id ? moveSymbolInActiveList(list, payload) : list,
    );
    set(watchlistListsAtom, lists);
    set(watchlistSortKeyAtom, "manual");
    set(watchlistSortDirAtom, "asc");
    persist(lists, activeId);
    const nextList = activeList(lists, activeId);

    runRemoteSync(get, set, "move symbol", async () => {
      await replaceRemoteLayoutFromLocal(nextList);
    });
  },
);

/**
 * Moves a section header, carrying its symbols along.
 *
 * Same manual-sort forcing as a symbol move: a header relocation is a layout
 * decision that any subsequent auto-sort would silently undo.
 */
export const moveWatchlistSectionAtom = atom(
  null,
  (get, set, payload: MoveSectionPayload) => {
    const activeId = get(activeWatchlistIdAtom);
    const lists = updateActive(get(watchlistListsAtom), activeId, (list) => {
      const baseline = materializeDisplayedSymbolOrder(list, payload.displayedOrder);
      const moved = moveSectionInList(baseline, payload.sectionId, payload.target);
      return { ...moved, sortKey: "manual", sortDir: "asc" };
    });
    set(watchlistListsAtom, lists);
    set(watchlistSortKeyAtom, "manual");
    set(watchlistSortDirAtom, "asc");
    persist(lists, activeId);
    const nextList = activeList(lists, activeId);

    runRemoteSync(get, set, "move section", async () => {
      await replaceRemoteLayoutFromLocal(nextList);
    });
  },
);

/**
 * Selects the sort column, or flips direction when the same column is chosen twice.
 *
 * Two exceptions to the flip: picking a different column always starts at
 * ascending, and manual ordering has no meaningful reverse, so it stays `asc`.
 *
 * Sort is stored per list rather than globally, which is why the write goes
 * through `updateActive` instead of only touching the top-level atoms.
 */
export const setWatchlistSortAtom = atom(null, (get, set, key: SortKey) => {
  const curKey = get(watchlistSortKeyAtom);
  const curDir = get(watchlistSortDirAtom);
  const nextDir: SortDir =
    key === "manual" ? "asc" : curKey === key && curDir === "asc" ? "desc" : "asc";
  const activeId = get(activeWatchlistIdAtom);
  const current = get(activeWatchlistAtom);
  set(watchlistSortKeyAtom, key);
  set(watchlistSortDirAtom, nextDir);
  const lists = updateActive(get(watchlistListsAtom), activeId, (list) => ({
    ...list,
    sortKey: key,
    sortDir: nextDir,
  }));
  set(watchlistListsAtom, lists);
  persist(lists, activeId);

  runRemoteSync(get, set, "set sort", async () => {
    if (!isServerWatchlistId(current.id)) return;
    await updateRemoteWatchlist(current.id, { sortKey: key, sortDir: nextDir });
  });
});
