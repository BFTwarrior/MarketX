"use client";

import { atom, type Getter, type Setter } from "jotai";
import { getAllMarketSymbols } from "@/services/market-data/symbols";
import {
  sanitizeListsForCatalog,
  syncSanitizedRemoteLayouts,
} from "./watchlistRemoteLayout";
import { marketSymbolCatalogStatusAtom } from "./marketSymbolStore";
import {
  EMPTY_REMOTE_LIST,
  activeList,
  persist,
  remoteWatchlistToLocal,
  type RemoteWatchlist,
  type WatchlistList,
} from "./watchlistModel";
import {
  activeWatchlistIdAtom,
  reconciledOfficialListAtom,
  watchlistListsAtom,
  watchlistSortDirAtom,
  watchlistSortKeyAtom,
  withBuiltInWatchlists,
} from "./watchlistState";

function readCatalogSet(): Set<string> {
  return new Set(
    getAllMarketSymbols().map((symbol) => symbol.id.trim().toUpperCase()),
  );
}

function selectActiveId(
  previousId: string,
  remoteActiveId: string | undefined,
  lists: WatchlistList[],
  official: WatchlistList | null,
): string {
  const requested = lists.find(
    (list) => list.id === (remoteActiveId ?? previousId),
  );
  return official && !requested?.symbols.length
    ? official.id
    : requested?.id ?? lists[0].id;
}

function commitPayload(
  get: Getter,
  set: Setter,
  payload: unknown[],
  remoteLists: WatchlistList[],
): void {
  const rawLists = remoteLists.length ? remoteLists : [EMPTY_REMOTE_LIST];
  const catalogSymbols = readCatalogSet();
  const useCatalog = get(marketSymbolCatalogStatusAtom) === "ready";
  const userLists = useCatalog && catalogSymbols.size
    ? sanitizeListsForCatalog(rawLists, catalogSymbols)
    : rawLists;
  const official = set(reconciledOfficialListAtom, userLists);
  const lists = withBuiltInWatchlists(userLists, official);
  const remoteActive = payload.find(
    (item): item is RemoteWatchlist =>
      Boolean(item) &&
      typeof item === "object" &&
      (item as RemoteWatchlist).active === true &&
      typeof (item as RemoteWatchlist).id === "string",
  );
  const activeId = selectActiveId(
    get(activeWatchlistIdAtom),
    remoteActive?.id,
    lists,
    official,
  );
  const nextActiveList = activeList(lists, activeId);
  set(watchlistListsAtom, lists);
  set(activeWatchlistIdAtom, activeId);
  set(watchlistSortKeyAtom, nextActiveList.sortKey);
  set(watchlistSortDirAtom, nextActiveList.sortDir);
  persist(lists, activeId);
  if (useCatalog && catalogSymbols.size) {
    syncSanitizedRemoteLayouts(
      get,
      set,
      rawLists,
      lists,
      "sanitize remote watchlist symbols",
    );
  }
}

/** Applies an untrusted backend watchlist payload to the local cache. */
export const applyRemoteWatchlistsAtom = atom(
  null,
  (get, set, payload: unknown) => {
    if (!Array.isArray(payload)) return;
    const remoteLists = payload
      .filter((item): item is RemoteWatchlist =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as RemoteWatchlist).id === "string" &&
        typeof (item as RemoteWatchlist).name === "string",
      )
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((item) => remoteWatchlistToLocal(item));
    commitPayload(get, set, payload, remoteLists);
  },
);
