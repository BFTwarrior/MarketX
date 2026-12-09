import assert from "node:assert/strict";
import test from "node:test";

import type { BackendDrawingWrite } from "../../src/services/api/resources/drawingsApi";
import type { DrawingSyncQueueSnapshot } from "../../src/components/chart/drawing/persistence/DrawingSyncQueue";
import {
  DRAWING_OUTBOX_CLAIM_TTL_MS,
  claimOrphanOutboxes,
  claimedOrphanTabIdsForTests,
  dirtyOrphanTabIdsForTests,
  drawingOutboxKey,
  drawingOutboxTabIdFromKey,
  getDrawingOutboxTabId,
  mergeOutboxSnapshots,
  migrateLegacyDrawingOutbox,
  persistDrawingOutbox,
  readDrawingOutbox,
  releaseClaimedOrphanOutboxes,
  resetClaimedOrphanOutboxesForTests,
  resetDrawingOutboxTabIdCache,
} from "../../src/components/chart/drawing/persistence/outboxStorage";

/**
 * The outbox used to live under a single localStorage key, so two tabs on the
 * same symbol overwrote each other's unsent writes. These tests pin the
 * replacement: one key per tab, orphans claimed without being deleted early.
 */

const LEGACY_KEY = "drawingSyncOutbox:v1";
const TAB_PREFIX = "drawingSyncOutbox:v2:";
const TAB_ID_SESSION_KEY = "drawingSyncTabId";

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const backing = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return backing.size;
    },
    clear() {
      backing.clear();
    },
    getItem(key: string) {
      return backing.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(backing.keys())[index] ?? null;
    },
    removeItem(key: string) {
      backing.delete(key);
    },
    setItem(key: string, value: string) {
      backing.set(key, String(value));
    },
  };
}

function write(id: string, symbol = "BTCUSDT"): BackendDrawingWrite {
  return {
    symbol,
    toolType: "trendline",
    clientId: id,
    clientRevision: 1,
    payload: {
      schemaVersion: 1,
      id,
      tool: "trendline",
      color: "#2962ff",
      lineWidth: 1.5,
      points: [
        { time: 1, price: 1 },
        { time: 2, price: 2 },
      ],
    },
  };
}

function snapshot(...ids: string[]): DrawingSyncQueueSnapshot {
  return { upserts: ids.map((id) => write(id)), deletes: [], retryAttempt: 0 };
}

/** Same drawing as {@link write}, at a different client revision. */
function writeVersion(id: string, clientRevision: number): BackendDrawingWrite {
  return { ...write(id), clientRevision };
}

function snapshotOf(upserts: BackendDrawingWrite[]): DrawingSyncQueueSnapshot {
  return { upserts, deletes: [], retryAttempt: 0 };
}

/** Installs a fake `window` and returns the two storages it exposes. */
function installWindow(initialLocal: Record<string, string> = {}) {
  const localStorage = createMemoryStorage(initialLocal);
  const sessionStorage = createMemoryStorage();
  (globalThis as unknown as { window: unknown }).window = {
    localStorage,
    sessionStorage,
    addEventListener() {},
    removeEventListener() {},
  };
  resetDrawingOutboxTabIdCache();
  resetClaimedOrphanOutboxesForTests();
  return { localStorage, sessionStorage };
}

function uninstallWindow() {
  delete (globalThis as unknown as { window?: unknown }).window;
  resetDrawingOutboxTabIdCache();
  resetClaimedOrphanOutboxesForTests();
}

function useTab(sessionStorage: Storage, tabId: string) {
  sessionStorage.setItem(TAB_ID_SESSION_KEY, tabId);
  resetDrawingOutboxTabIdCache();
}

test("each tab persists to its own key so one tab cannot overwrite another", () => {
  const { localStorage, sessionStorage } = installWindow();
  try {
    useTab(sessionStorage, "tab-a");
    persistDrawingOutbox("tab-a", snapshot("a1"));

    useTab(sessionStorage, "tab-b");
    persistDrawingOutbox("tab-b", snapshot("b1"));

    // This is the original bug: both tabs on the same symbol. With one shared
    // key the second write erased the first; with per-tab keys both survive.
    assert.deepEqual(
      readDrawingOutbox("tab-a")?.upserts.map((item) => item.clientId),
      ["a1"],
    );
    assert.deepEqual(
      readDrawingOutbox("tab-b")?.upserts.map((item) => item.clientId),
      ["b1"],
    );
    assert.equal(localStorage.length, 2);
  } finally {
    uninstallWindow();
  }
});

test("a closing tab never erases the other tab's pending work", () => {
  const { localStorage, sessionStorage } = installWindow();
  try {
    useTab(sessionStorage, "tab-a");
    persistDrawingOutbox("tab-a", snapshot("a1"));
    useTab(sessionStorage, "tab-b");
    persistDrawingOutbox("tab-b", snapshot("b1"));

    // Tab A flushes: its own key empties, tab B's queue must be untouched.
    persistDrawingOutbox("tab-a", { upserts: [], deletes: [], retryAttempt: 0 });

    assert.equal(readDrawingOutbox("tab-a"), null);
    assert.deepEqual(
      readDrawingOutbox("tab-b")?.upserts.map((item) => item.clientId),
      ["b1"],
    );
    assert.equal(localStorage.length, 1);
  } finally {
    uninstallWindow();
  }
});

test("empty outboxes remove their key instead of leaving dead entries", () => {
  const { localStorage } = installWindow();
  try {
    persistDrawingOutbox("tab-a", snapshot("a1"));
    assert.equal(localStorage.length, 1);
    persistDrawingOutbox("tab-a", { upserts: [], deletes: [], retryAttempt: 0 });
    assert.equal(localStorage.length, 0);
  } finally {
    uninstallWindow();
  }
});

test("the legacy single key is not mistaken for a per-tab key", () => {
  assert.equal(drawingOutboxTabIdFromKey(LEGACY_KEY), null);
  assert.equal(drawingOutboxTabIdFromKey(`${TAB_PREFIX}tab-a`), "tab-a");
  // The trailing colon is what keeps the two namespaces apart.
  assert.ok(!LEGACY_KEY.startsWith(TAB_PREFIX));
});

test("legacy outbox migrates into the tab key and is idempotent", () => {
  const legacyPayload = JSON.stringify(snapshot("legacy-1"));
  const { localStorage, sessionStorage } = installWindow({ [LEGACY_KEY]: legacyPayload });
  try {
    useTab(sessionStorage, "tab-a");

    assert.equal(migrateLegacyDrawingOutbox(), true);
    assert.equal(localStorage.getItem(LEGACY_KEY), null);
    assert.deepEqual(
      readDrawingOutbox("tab-a")?.upserts.map((item) => item.clientId),
      ["legacy-1"],
    );

    // A second run has nothing left to do and must not duplicate or drop data.
    assert.equal(migrateLegacyDrawingOutbox(), true);
    assert.deepEqual(
      readDrawingOutbox("tab-a")?.upserts.map((item) => item.clientId),
      ["legacy-1"],
    );
  } finally {
    uninstallWindow();
  }
});

test("unreadable legacy payload is left in place rather than discarded", () => {
  const { localStorage, sessionStorage } = installWindow({ [LEGACY_KEY]: "{not json" });
  try {
    useTab(sessionStorage, "tab-a");
    // A malformed payload is still a copy of the user's queued work. Keeping it
    // costs nothing; deleting it would destroy whatever can still be recovered.
    assert.equal(migrateLegacyDrawingOutbox(), false);
    assert.equal(localStorage.getItem(LEGACY_KEY), "{not json");
    assert.equal(readDrawingOutbox("tab-a"), null);
  } finally {
    uninstallWindow();
  }
});

test("claiming an orphan merges it without deleting the source key", () => {
  const { localStorage } = installWindow();
  try {
    persistDrawingOutbox("tab-a", snapshot("a1"));
    persistDrawingOutbox("tab-b", snapshot("b1"));

    const ownB = readDrawingOutbox("tab-b");
    assert.ok(ownB);
    const merged = claimOrphanOutboxes("tab-b", ownB);

    // tab-a's work is folded in; tab-b's own work came from `base`.
    assert.deepEqual(
      merged.upserts.map((item) => item.clientId).sort(),
      ["a1", "b1"],
    );
    // The claim must not delete: tab B could crash before sending a1.
    assert.notEqual(localStorage.getItem(drawingOutboxKey("tab-a")), null);
    // The claiming tab's own key is never claimed away from it.
    assert.notEqual(localStorage.getItem(drawingOutboxKey("tab-b")), null);
    assert.deepEqual(claimedOrphanTabIdsForTests(), ["tab-a"]);
  } finally {
    uninstallWindow();
  }
});

test("releasing claimed keys deletes them, and only them", () => {
  const { localStorage } = installWindow();
  try {
    persistDrawingOutbox("tab-a", snapshot("a1"));
    persistDrawingOutbox("tab-b", snapshot("b1"));

    // tab-a belongs to another tab and is claimed; tab-b is us and is skipped.
    claimOrphanOutboxes("tab-b", readDrawingOutbox("tab-b") ?? snapshot());
    releaseClaimedOrphanOutboxes();

    assert.equal(localStorage.getItem(drawingOutboxKey("tab-a")), null);
    assert.notEqual(localStorage.getItem(drawingOutboxKey("tab-b")), null);
    assert.deepEqual(claimedOrphanTabIdsForTests(), []);
  } finally {
    uninstallWindow();
  }
});

test("the claiming tab's own key survives a claim", () => {
  const { localStorage } = installWindow();
  try {
    persistDrawingOutbox("tab-b", snapshot("b1"));
    claimOrphanOutboxes("tab-b", { upserts: [], deletes: [], retryAttempt: 0 });
    // Own key is restored separately; the claim loop must skip it.
    assert.deepEqual(
      readDrawingOutbox("tab-b")?.upserts.map((item) => item.clientId),
      ["b1"],
    );
    assert.equal(localStorage.getItem(LEGACY_KEY), null);
  } finally {
    uninstallWindow();
  }
});

test("the tab id is stable within a tab and differs between tabs", () => {
  const { sessionStorage } = installWindow();
  try {
    sessionStorage.setItem(TAB_ID_SESSION_KEY, "tab-a");
    resetDrawingOutboxTabIdCache();
    const first = getDrawingOutboxTabId();
    const second = getDrawingOutboxTabId();
    assert.equal(first, "tab-a");
    // Memoised: repeated reads must not mint a new id mid-session.
    assert.equal(first, second);

    // A different tab sees a different sessionStorage and therefore a new id.
    resetDrawingOutboxTabIdCache();
    sessionStorage.clear();
    const fresh = getDrawingOutboxTabId();
    assert.notEqual(fresh, "tab-a");
    assert.ok(fresh && fresh.length > 0);
  } finally {
    uninstallWindow();
  }
});

test("merging keeps the newer client revision regardless of side", () => {
  const older = snapshotOf([writeVersion("d1", 1)]);
  const newer = snapshotOf([writeVersion("d1", 5)]);

  // The orphan (incoming) is newer, so it must win even though it is not `base`.
  // An unconditional "base wins" rule would drop the newer edit — the exact
  // "old overwrites new" failure this merge exists to prevent.
  assert.equal(mergeOutboxSnapshots(older, newer).upserts[0].clientRevision, 5);
  // Argument order must not decide the winner either.
  assert.equal(mergeOutboxSnapshots(newer, older).upserts[0].clientRevision, 5);
});

test("a missing clientRevision counts as zero when merging", () => {
  const untagged: BackendDrawingWrite = { ...write("d1"), clientRevision: undefined };
  const tagged = writeVersion("d1", 1);

  const merged = mergeOutboxSnapshots(snapshotOf([untagged]), snapshotOf([tagged]));
  assert.equal(merged.upserts[0].clientRevision, 1);
});

test("a fresh claim by another tab blocks re-claiming", (t) => {
  let clock = 1_000_000;
  t.mock.method(Date, "now", () => clock);
  const { localStorage } = installWindow();
  try {
    persistDrawingOutbox("tab-a", snapshot("a1"));

    const first = claimOrphanOutboxes("tab-b", snapshotOf([]));
    assert.deepEqual(
      first.upserts.map((item) => item.clientId),
      ["a1"],
    );

    // A page that opens moments later must not re-send the same work: that is
    // the loop this claim marker exists to stop.
    clock += 1000;
    const second = claimOrphanOutboxes("tab-c", snapshotOf([]));
    assert.deepEqual(second.upserts, []);

    // The key is still on disk — a claim does not delete anything.
    assert.notEqual(localStorage.getItem(drawingOutboxKey("tab-a")), null);
  } finally {
    uninstallWindow();
  }
});

test("an expired claim can be taken over", (t) => {
  let clock = 1_000_000;
  t.mock.method(Date, "now", () => clock);
  const { localStorage } = installWindow();
  try {
    persistDrawingOutbox("tab-a", snapshot("a1"));
    claimOrphanOutboxes("tab-b", snapshotOf([]));

    // Past the TTL the previous claimer is presumed dead, so the work must be
    // recoverable rather than locked away forever.
    clock += DRAWING_OUTBOX_CLAIM_TTL_MS + 1;
    const takeover = claimOrphanOutboxes("tab-c", snapshotOf([]));

    assert.deepEqual(
      takeover.upserts.map((item) => item.clientId),
      ["a1"],
    );
    assert.notEqual(localStorage.getItem(drawingOutboxKey("tab-a")), null);
  } finally {
    uninstallWindow();
  }
});

test("a claim expires exactly at the TTL boundary", (t) => {
  let clock = 1_000_000;
  t.mock.method(Date, "now", () => clock);
  installWindow();
  try {
    persistDrawingOutbox("tab-a", snapshot("a1"));
    claimOrphanOutboxes("tab-b", snapshotOf([]));

    // The freshness test is a strict `<`, so a claim aged exactly TTL seconds
    // is already stealable. This test exists to stop anyone quietly relaxing it
    // to `<=`, which would let a dead tab lock a key one tick longer.
    clock += DRAWING_OUTBOX_CLAIM_TTL_MS;
    const takeover = claimOrphanOutboxes("tab-c", snapshotOf([]));
    assert.deepEqual(
      takeover.upserts.map((item) => item.clientId),
      ["a1"],
    );
  } finally {
    uninstallWindow();
  }
});

test("this tab's own claim never blocks it", (t) => {
  let clock = 1_000_000;
  t.mock.method(Date, "now", () => clock);
  installWindow();
  try {
    persistDrawingOutbox("tab-a", snapshot("a1"));
    claimOrphanOutboxes("tab-b", snapshotOf([]));

    // Reloading a tab keeps its sessionStorage id, so the "foreign" claim is
    // actually this page resuming its own work; it must not be locked out.
    clock += 1000;
    const resumed = claimOrphanOutboxes("tab-b", snapshotOf([]));
    assert.deepEqual(
      resumed.upserts.map((item) => item.clientId),
      ["a1"],
    );
  } finally {
    uninstallWindow();
  }
});

test("a corrupt orphan outbox is deferred, not deleted during hydration", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const { localStorage } = installWindow();
  try {
    localStorage.setItem(drawingOutboxKey("tab-a"), "{broken");
    persistDrawingOutbox("tab-b", snapshot("b1"));
    const own = readDrawingOutbox("tab-b");
    assert.ok(own);

    claimOrphanOutboxes("tab-b", own);

    // Removing a user's storage key during hydration, before anything was even
    // attempted, is a surprise that cannot be undone. The key waits for the
    // release step and leaves a trace so the case can be investigated.
    assert.notEqual(localStorage.getItem(drawingOutboxKey("tab-a")), null);
    assert.deepEqual(dirtyOrphanTabIdsForTests(), ["tab-a"]);
    assert.equal(warn.mock.callCount(), 1);

    releaseClaimedOrphanOutboxes();
    assert.equal(localStorage.getItem(drawingOutboxKey("tab-a")), null);
    assert.deepEqual(dirtyOrphanTabIdsForTests(), []);
  } finally {
    uninstallWindow();
  }
});
