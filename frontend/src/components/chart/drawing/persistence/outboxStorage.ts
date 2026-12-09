/**
 * Per-tab storage for the drawing sync outbox.
 *
 * Why per tab and not per symbol: the bug this replaces is two tabs on the
 * SAME symbol. Keying by symbol would put both tabs on one key and keep the
 * whole-key overwrite. The outbox holds "writes this page has not sent yet",
 * so the isolation dimension is the page, not the instrument.
 *
 * The tab id lives in sessionStorage, whose semantics match exactly what is
 * needed: it survives a reload of the same tab (unsent work is still this
 * tab's) and is isolated between tabs (no tab can overwrite another's queue).
 */
import { localStore } from "@/services/storage";
import {
  DRAWING_OUTBOX_KEY,
  DRAWING_OUTBOX_TAB_PREFIX,
} from "@/store/chart/chartKernel";
import {
  deleteKey,
  upsertKey,
  type DrawingSyncQueueSnapshot,
} from "./DrawingSyncQueue";
import type {
  BackendDrawingDelete,
  BackendDrawingWrite,
} from "@/services/api/resources/drawingsApi";

/** Current on-disk format, stored alongside the payload as a sanity marker. */
export const DRAWING_OUTBOX_FORMAT_VERSION = 2;

/**
 * Prefix shared by every per-tab key. The trailing colon is load-bearing: the
 * legacy key `drawingSyncOutbox:v1` must NOT match it, or the per-tab reader
 * would treat the single-key payload as a per-tab payload.
 */
export const DRAWING_OUTBOX_PREFIX = DRAWING_OUTBOX_TAB_PREFIX;

const TAB_ID_SESSION_KEY = "drawingSyncTabId";

/**
 * How long a claim stays exclusive, in milliseconds.
 *
 * Without this, a tab whose unsent work never drains would leave an orphan key
 * that every later page re-claims and re-sends on every start: repeated backend
 * calls, repeated 409s, and polluted conflict metrics. The key itself is only a
 * few hundred bytes and the user never sees it, so leaving it on disk is fine —
 * re-claiming it forever is what actually costs something.
 */
export const DRAWING_OUTBOX_CLAIM_TTL_MS = 10 * 60 * 1000;

/** Snapshot as written to storage, tagged with the format that produced it. */
export interface StoredDrawingOutbox extends DrawingSyncQueueSnapshot {
  formatVersion: typeof DRAWING_OUTBOX_FORMAT_VERSION;
  /** Tab that claimed this key and is currently responsible for its contents. */
  claimedBy?: string;
  /** Epoch milliseconds of the claim, used to expire a dead claimer's hold. */
  claimedAt?: number;
}

export const EMPTY_OUTBOX_SNAPSHOT: DrawingSyncQueueSnapshot = {
  upserts: [],
  deletes: [],
  retryAttempt: 0,
};

let cachedTabId: string | null = null;

function createTabId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid;
  // Fallback for environments without randomUUID. Collision probability is
  // irrelevant here: the id only has to be unique among a user's open tabs.
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Returns this tab's stable id, creating and persisting one on first use.
 * Returns `null` during SSR, where neither sessionStorage nor a tab exist.
 */
export function getDrawingOutboxTabId(): string | null {
  if (typeof window === "undefined") return null;
  if (cachedTabId) return cachedTabId;
  try {
    const existing = window.sessionStorage.getItem(TAB_ID_SESSION_KEY);
    if (existing) {
      cachedTabId = existing;
      return cachedTabId;
    }
    const created = createTabId();
    window.sessionStorage.setItem(TAB_ID_SESSION_KEY, created);
    cachedTabId = created;
    return cachedTabId;
  } catch {
    // Private mode may throw on sessionStorage. Fall back to an in-memory id:
    // the tab still works, it just cannot recover its outbox after a reload.
    cachedTabId = createTabId();
    return cachedTabId;
  }
}

/** Test hook: forget the memoised id so sessionStorage is re-read. */
export function resetDrawingOutboxTabIdCache(): void {
  cachedTabId = null;
}

export function drawingOutboxKey(tabId: string): string {
  return `${DRAWING_OUTBOX_PREFIX}${tabId}`;
}

/**
 * Extracts the tab id from a storage key. Returns `null` for keys that do not
 * belong to the per-tab namespace, including the legacy single key.
 */
export function drawingOutboxTabIdFromKey(key: string): string | null {
  if (!key.startsWith(DRAWING_OUTBOX_PREFIX)) return null;
  const tabId = key.slice(DRAWING_OUTBOX_PREFIX.length);
  // An empty suffix means a malformed key; treat it as not ours.
  return tabId.length > 0 ? tabId : null;
}

function isSnapshotShape(value: unknown): value is DrawingSyncQueueSnapshot {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<DrawingSyncQueueSnapshot>;
  return Array.isArray(candidate.upserts) && Array.isArray(candidate.deletes);
}

export function isEmptyOutbox(snapshot: DrawingSyncQueueSnapshot): boolean {
  return snapshot.upserts.length === 0 && snapshot.deletes.length === 0;
}

/**
 * Reads one tab's outbox together with its bookkeeping fields.
 *
 * Separate from {@link readDrawingOutbox} because the claim markers must be
 * inspected before merging, while callers that only want the queue get the
 * plain snapshot.
 */
function readStoredOutbox(tabId: string): StoredDrawingOutbox | null {
  const stored = localStore.get<unknown>(drawingOutboxKey(tabId), null);
  return isSnapshotShape(stored) ? (stored as StoredDrawingOutbox) : null;
}

/** Reads one tab's outbox. Returns `null` when absent or unreadable. */
export function readDrawingOutbox(tabId: string): DrawingSyncQueueSnapshot | null {
  return readStoredOutbox(tabId);
}

/**
 * Stamps a claim marker onto another tab's key.
 *
 * Losing this write is survivable — the merge already happened in memory — it
 * only means the next page may claim the key again. So a failure is swallowed
 * rather than propagated.
 *
 * WARNING: this writes a whole key with `localStore.set`, which broadcasts a
 * `storage` event to every other same-origin document. Nothing listens for the
 * outbox prefix today, so the write is silent. If outbox keys ever get a
 * `storage` listener — for instance to sync orphan state across tabs — that
 * listener must first make claim writes idempotent, or the sequence
 * "A claims and writes → B reacts → B claims and writes → A reacts" becomes an
 * endless cross-tab ping-pong.
 */
function markOutboxClaimed(
  tabId: string,
  stored: StoredDrawingOutbox,
  claimedBy: string,
  claimedAt: number,
): void {
  try {
    localStore.set(drawingOutboxKey(tabId), { ...stored, claimedBy, claimedAt });
  } catch {
    /* quota or private mode: the claim simply will not be recorded */
  }
}

/**
 * Reports whether another live tab holds a fresh claim on this key.
 *
 * A claim expires so that a tab which dies mid-flight cannot lock the key
 * forever: after {@link DRAWING_OUTBOX_CLAIM_TTL_MS} any tab may take over.
 * A claim stamped by this tab never blocks it — the same tab id after a reload
 * is this page resuming its own work.
 */
function hasLiveForeignClaim(stored: StoredDrawingOutbox, tabId: string, now: number): boolean {
  if (!stored.claimedBy || stored.claimedBy === tabId) return false;
  const claimedAt = stored.claimedAt ?? 0;
  return now - claimedAt < DRAWING_OUTBOX_CLAIM_TTL_MS;
}

export function writeDrawingOutbox(
  tabId: string,
  snapshot: DrawingSyncQueueSnapshot,
): void {
  const stored: StoredDrawingOutbox = {
    formatVersion: DRAWING_OUTBOX_FORMAT_VERSION,
    upserts: snapshot.upserts,
    deletes: snapshot.deletes,
    retryAttempt: snapshot.retryAttempt,
  };
  localStore.set(drawingOutboxKey(tabId), stored);
}

export function removeDrawingOutbox(tabId: string): void {
  localStore.remove(drawingOutboxKey(tabId));
}

/**
 * Persists this tab's queue. An empty queue removes the key instead of writing
 * an empty payload, which is what keeps finished work from leaving dead keys
 * behind. Only this tab's own key is ever touched here.
 */
export function persistDrawingOutbox(
  tabId: string,
  snapshot: DrawingSyncQueueSnapshot,
): void {
  if (isEmptyOutbox(snapshot)) removeDrawingOutbox(tabId);
  else writeDrawingOutbox(tabId, snapshot);
}

/**
 * Picks the write to keep when the same drawing appears in both inputs.
 *
 * The client revision is the only ordering signal available: a newer edit must
 * win even when it arrived from another tab. Preferring the base entry
 * unconditionally would let this tab's older copy discard a newer orphan, which
 * is the "old overwrites new" failure this merge exists to prevent.
 *
 * A tie keeps the existing entry, so merging is deterministic regardless of
 * iteration order. A missing revision counts as 0.
 *
 * Note for future readers: a tie means two tabs edited the same drawing from
 * the same base revision. That should not happen in normal flow (the revision
 * advances on every edit), so if it does it is a race, and one side has to be
 * dropped. Discarding the candidate on a tie is deliberate, not a bug: a stable
 * rule that is reproducible and debuggable beats picking arbitrarily.
 */
function pickNewerWrite(
  existing: BackendDrawingWrite | undefined,
  candidate: BackendDrawingWrite,
): BackendDrawingWrite {
  if (!existing) return candidate;
  const existingRevision = existing.clientRevision ?? 0;
  const candidateRevision = candidate.clientRevision ?? 0;
  return candidateRevision > existingRevision ? candidate : existing;
}

/**
 * Merges two outboxes.
 *
 * Upserts are resolved by client revision (newer wins). Deletes carry no
 * revision, so the base entry is kept — there is no evidence to prefer either
 * side, and a stable rule beats an arbitrary one.
 *
 * Callers rely on the base direction only as a tie-breaker:
 * - hydrate merges `base = live queue`, `incoming = disk`
 * - migration merges `base = already-migrated key`, `incoming = legacy key`
 */
export function mergeOutboxSnapshots(
  base: DrawingSyncQueueSnapshot,
  incoming: DrawingSyncQueueSnapshot,
): DrawingSyncQueueSnapshot {
  const upserts = new Map<string, BackendDrawingWrite>();
  const deletes = new Map<string, BackendDrawingDelete>();
  for (const item of base.upserts) upserts.set(upsertKey(item), item);
  for (const item of incoming.upserts) {
    const key = upsertKey(item);
    upserts.set(key, pickNewerWrite(upserts.get(key), item));
  }
  for (const item of incoming.deletes) deletes.set(deleteKey(item), item);
  for (const item of base.deletes) deletes.set(deleteKey(item), item);
  return {
    upserts: [...upserts.values()],
    deletes: [...deletes.values()],
    retryAttempt: Math.max(base.retryAttempt, incoming.retryAttempt),
  };
}

/**
 * Outboxes claimed from other tabs but not yet released. A claimed key stays
 * on disk until the work it holds has actually been sent, so a crash at any
 * point before that leaves a recoverable copy behind.
 */
const claimedOrphanTabIds = new Set<string>();

/**
 * Orphans whose payload could not be parsed. They are unreadable, but they are
 * still the user's storage: deleting them during hydration would make a key
 * vanish with no send attempt behind it. Deletion waits for the same release
 * step as claimed keys, and the event is logged so it can be investigated.
 */
const dirtyOrphanTabIds = new Set<string>();

/**
 * Claims every outbox that belongs to another tab by folding it into `base`.
 *
 * The source keys are deliberately NOT deleted here. Deleting on claim would
 * mean "B merges tabA's key, removes it, then crashes before sending" loses
 * the data permanently — A is already gone and the key is gone. Ownership is
 * transferred in name only; {@link releaseClaimedOrphanOutboxes} drops the
 * keys once the queue reports nothing left to send.
 *
 * This tab's own key is skipped: it is restored separately, and touching it
 * would throw away work that has not been sent yet.
 *
 * A key claimed by another live tab is also skipped. A tab whose queue never
 * drains would otherwise be re-claimed and re-sent by every page that opens
 * afterwards; the claim marker bounds that to one attempt per
 * {@link DRAWING_OUTBOX_CLAIM_TTL_MS}, after which a dead claimer's hold lapses.
 *
 * KNOWN AND ACCEPTED COST — partial sends are replayed in full. The claim
 * snapshot on disk is the whole queue as it stood when the key was claimed; it
 * is never reduced as individual items succeed. So if the claiming tab sends
 * three of five items and then dies, the next tab to take over re-sends all
 * five, and those three come back as 409 → rebase → retry. The final state is
 * still correct (upserts carry a clientId, deletes are idempotent); the only
 * cost is wasted round-trips and an inflated revision. This is deliberate: the
 * alternative is tracking per-item acknowledgement across tabs, which buys
 * little for a low-frequency recovery path. It is not a missing sync.
 */
export function claimOrphanOutboxes(
  tabId: string,
  base: DrawingSyncQueueSnapshot,
): DrawingSyncQueueSnapshot {
  let merged = base;
  const now = Date.now();
  for (const key of localStore.keysByPrefix(DRAWING_OUTBOX_PREFIX)) {
    const ownerTabId = drawingOutboxTabIdFromKey(key);
    if (!ownerTabId || ownerTabId === tabId) continue;

    const stored = readStoredOutbox(ownerTabId);
    if (!stored) {
      // Nothing can be recovered from this payload, but removing it here would
      // delete the user's storage before anything was even attempted. Remember
      // it and let the release step do the deleting, with a trace left behind.
      if (!dirtyOrphanTabIds.has(ownerTabId)) {
        dirtyOrphanTabIds.add(ownerTabId);
        console.warn("[drawing-outbox] unreadable orphan outbox deferred", {
          key: drawingOutboxKey(ownerTabId),
        });
      }
      continue;
    }

    // Someone else is already responsible for this key. Skipping keeps the work
    // from being sent twice and keeps conflict metrics meaningful.
    if (hasLiveForeignClaim(stored, tabId, now)) continue;

    merged = mergeOutboxSnapshots(merged, stored);
    claimedOrphanTabIds.add(ownerTabId);
    markOutboxClaimed(ownerTabId, stored, tabId, now);
  }
  return merged;
}

/**
 * Deletes the keys claimed by {@link claimOrphanOutboxes}, including the
 * unreadable ones deferred there.
 *
 * Call this only when the queue has nothing left to send. Dropping them earlier
 * would discard the only copy of another tab's work whose send has not been
 * acknowledged yet.
 */
export function releaseClaimedOrphanOutboxes(): void {
  for (const tabId of claimedOrphanTabIds) removeDrawingOutbox(tabId);
  claimedOrphanTabIds.clear();
  for (const tabId of dirtyOrphanTabIds) removeDrawingOutbox(tabId);
  dirtyOrphanTabIds.clear();
}

/** Test hook: forget which keys were claimed without touching storage. */
export function resetClaimedOrphanOutboxesForTests(): void {
  claimedOrphanTabIds.clear();
  dirtyOrphanTabIds.clear();
}

export function claimedOrphanTabIdsForTests(): string[] {
  return [...claimedOrphanTabIds];
}

export function dirtyOrphanTabIdsForTests(): string[] {
  return [...dirtyOrphanTabIds];
}

/**
 * Folds the legacy single-key outbox into this tab's key. Idempotent and
 * conservative: the legacy key is removed only after the write was verified,
 * so a crash or a quota error leaves the original data intact for a next run.
 *
 * @returns `true` when there is no legacy data left to migrate.
 */
export function migrateLegacyDrawingOutbox(): boolean {
  // Distinguish "absent" from "present but unparsable": `get` collapses both to
  // its fallback, and treating a corrupted payload as absent would silently
  // leave it on disk forever while reporting success.
  if (!localStore.has(DRAWING_OUTBOX_KEY)) return true;

  const legacy = localStore.get<unknown>(DRAWING_OUTBOX_KEY, null);
  if (!isSnapshotShape(legacy)) return false;

  const targetTabId = getDrawingOutboxTabId();
  if (!targetTabId) return false;

  const incoming: DrawingSyncQueueSnapshot = {
    upserts: legacy.upserts,
    deletes: legacy.deletes,
    retryAttempt: legacy.retryAttempt ?? 0,
  };
  const existing = readDrawingOutbox(targetTabId) ?? EMPTY_OUTBOX_SNAPSHOT;
  // `existing` wins so a repeated run cannot undo an earlier migration.
  const merged = mergeOutboxSnapshots(existing, incoming);

  try {
    writeDrawingOutbox(targetTabId, merged);
  } catch {
    return false;
  }

  // Verify the write landed before dropping the only remaining copy.
  const verified = readDrawingOutbox(targetTabId);
  if (!verified) return false;
  if (verified.upserts.length < merged.upserts.length) return false;

  localStore.remove(DRAWING_OUTBOX_KEY);
  return true;
}
