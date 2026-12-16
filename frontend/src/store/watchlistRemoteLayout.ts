"use client";
import { type Getter, type Setter } from "jotai";
import { replaceWatchlistLayout as replaceRemoteWatchlistLayout } from "@/services/api/resources/watchlistsApi";
import { getAllMarketSymbols } from "@/services/market-data/symbols";
import { legacySymbolAliases } from "@/services/market-data/symbolAliases";
import { sanitizeListForCatalog } from "./watchlistLayout";
import { WatchlistSyncQueue } from "./watchlistSyncQueue";
import { createRemoteWatchlistLayoutPayload } from "./watchlistPersistence";
import { isServerWatchlistId, runRemoteSync } from "./watchlistSyncCore";
import { type WatchlistList } from "./watchlistModel";

const remoteLayoutSyncQueue = new WatchlistSyncQueue();

export function currentCatalogSet(): Set<string> {
  return new Set(getAllMarketSymbols().map((symbol) => symbol.id.toUpperCase()));
}

export function sanitizeListsForCatalog(
  lists: WatchlistList[],
  catalogSymbols: ReadonlySet<string>,
): WatchlistList[] {
  return lists.map((list) =>
    sanitizeListForCatalog(list, catalogSymbols, legacySymbolAliases()),
  );
}

export function listLayoutChanged(a: WatchlistList, b: WatchlistList): boolean {
  return (
    a.symbols.join("\0") !== b.symbols.join("\0") ||
    JSON.stringify(createRemoteWatchlistLayoutPayload(a).sections) !==
      JSON.stringify(createRemoteWatchlistLayoutPayload(b).sections)
  );
}

export function syncSanitizedRemoteLayouts(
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
