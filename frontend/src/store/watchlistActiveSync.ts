"use client";

import type { Getter, Setter } from "jotai";
import { setActiveWatchlist as setRemoteActiveWatchlist } from "@/services/api/resources/watchlistsApi";
import { activeWatchlistIdAtom } from "./watchlistState";
import { WatchlistSyncQueue } from "./watchlistSyncQueue";
import { isServerWatchlistId, runRemoteSync } from "./watchlistSyncCore";

const remoteActiveSyncQueue = new WatchlistSyncQueue();

/** Serializes active-list writes and drops stale queued selections. */
export function queueRemoteActiveList(
  get: Getter,
  set: Setter,
  listId: string,
): void {
  if (!isServerWatchlistId(listId)) return;
  runRemoteSync(get, set, "set active list", () =>
    remoteActiveSyncQueue.enqueue("active", async () => {
      if (get(activeWatchlistIdAtom) !== listId) return;
      await setRemoteActiveWatchlist(listId);
    }),
  );
}
