"use client";

/**
 * Shared remote-sync primitives for the watchlist store.
 *
 * These are the pieces that every write path needs but that have no business
 * state of their own: whether a session exists, whether an id is server-backed,
 * how a failed sync gets reported, and the wrapper that fires the request.
 *
 * This module deliberately imports nothing from `watchlistStore` or
 * `watchlistSections` — that is what keeps the dependency direction one-way and
 * avoids an import cycle. The two id constants live here for the same reason:
 * `isServerWatchlistId` needs them, and leaving them in the store would force a
 * back-reference.
 */

import type { Getter, Setter } from "jotai";
import { backendSessionAtom } from "@/store/authStore";
import { reportFrontendError } from "@/services/feedback/errorReporter";

/**
 * Id of the implicit default list every workspace starts with.
 *
 * Local-only by construction: it is filtered out by `isServerWatchlistId`, so a
 * list carrying this id is never pushed to the backend.
 */
export const DEFAULT_LIST_ID = "default";

/**
 * Id of the read-only starter list shipped with the app.
 *
 * The colon in the name matters — `isServerWatchlistId` rejects ids starting
 * with `wl`, and the `builtin:` prefix additionally marks it as not user-owned.
 */
export const OFFICIAL_DEFAULT_LIST_ID = "builtin:official-default";

/** True when a logged-in backend session exists, which gates every remote write. */
export function isRemoteSyncEnabled(get: Getter): boolean {
  return get(backendSessionAtom);
}

/**
 * True when an id belongs to a backend-stored list rather than a local-only one.
 *
 * Three shapes count as local: the implicit default list, the built-in starter
 * list, and anything minted by the client-side `uid("wl")` generator. Everything
 * else came back from the server and can be synced.
 */
export function isServerWatchlistId(id: string): boolean {
  return (
    id !== DEFAULT_LIST_ID &&
    id !== OFFICIAL_DEFAULT_LIST_ID &&
    !id.startsWith("wl")
  );
}

/** Reports a failed sync through the shared frontend error channel. */
function logRemoteSyncError(action: string, error: unknown): void {
  reportFrontendError(error, {
    title: "Watchlist sync failed",
    logPrefix: `Watchlist sync failed (${action})`,
  });
}

/**
 * Runs a remote write without blocking the caller.
 *
 * Two behaviours worth noting: it is a silent no-op when no backend session
 * exists, so local-only usage never produces errors; and it always swallows the
 * promise rejection into the error reporter, which is why call sites do not
 * `await` it.
 */
export function runRemoteSync(
  get: Getter,
  _set: Setter,
  action: string,
  work: () => Promise<unknown>,
): void {
  if (!isRemoteSyncEnabled(get)) return;
  void work().catch((error) => logRemoteSyncError(action, error));
}
