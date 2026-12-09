import assert from "node:assert/strict";
import { test } from "node:test";

import { RECONNECT_BACKOFF_MS } from "../../src/types/marketData";
import { ReplaySocket } from "../../src/services/replay/replaySocket";

/**
 * Behaviour-level guard for the replay socket reconnect backoff.
 *
 * The sibling `replaySocketBackoff.test.ts` asserts on the *source text* of
 * `replaySocket.ts`. That style of assertion is a snapshot of how the code was
 * written, not of what it does: it goes red when an equivalent rewrite lands
 * (false red) and it stays green when the logic is broken in a way the regex
 * cannot see (false green). It only catches "someone deleted this line".
 *
 * These tests drive the real schedule instead. `scheduleReconnect` is reached
 * through the class itself, and `setTimeout` is replaced with a recorder so the
 * delays the socket actually asks for are observable without waiting for them.
 * Breaking the growth (for example always indexing `RECONNECT_BACKOFF_MS[0]`)
 * fails `delays[1] > delays[0]` immediately.
 */

/** Minimal stand-in for ReplayClientStore: the schedule never reads it. */
function stubStore() {
  return {
    setConnection: () => undefined,
    replaceSession: () => undefined,
  };
}

interface TimerRecorder {
  delays: number[];
  restore: () => void;
}

/**
 * Replaces the global timers with a recorder. Callbacks are never invoked: the
 * assertions are about the schedule the socket requests, not about the retry
 * request itself (which needs a live backend).
 */
function recordTimers(): TimerRecorder {
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  const delays: number[] = [];
  const fakeSetTimeout = ((callback: () => void, ms?: number) => {
    void callback;
    delays.push(ms ?? 0);
    return 0 as unknown as ReturnType<typeof setTimeout>;
  }) as unknown as typeof setTimeout;
  const fakeClearTimeout = (() => undefined) as unknown as typeof clearTimeout;
  globalThis.setTimeout = fakeSetTimeout;
  globalThis.clearTimeout = fakeClearTimeout;
  return {
    delays,
    restore: () => {
      globalThis.setTimeout = originalSetTimeout;
      globalThis.clearTimeout = originalClearTimeout;
    },
  };
}

function newSocket(): ReplaySocket {
  return new ReplaySocket("session-under-test", stubStore() as never);
}

/** `scheduleReconnect` is private by design; the test reaches it deliberately. */
function schedule(socket: ReplaySocket): void {
  (socket as unknown as { scheduleReconnect: () => void }).scheduleReconnect();
}

test("replay socket walks the shared backoff schedule and then holds at the cap", () => {
  const timers = recordTimers();
  try {
    const socket = newSocket();
    for (let attempt = 0; attempt < 6; attempt += 1) schedule(socket);

    // Six consecutive failures: the first five climb, the sixth is already capped.
    assert.deepEqual(timers.delays, [1000, 2000, 5000, 10000, 30000, 30000]);
  } finally {
    timers.restore();
  }
});

test("replay socket delay actually grows between consecutive attempts", () => {
  const timers = recordTimers();
  try {
    const socket = newSocket();
    for (let attempt = 0; attempt < 5; attempt += 1) schedule(socket);

    // This is the assertion the source-text test cannot make: it fails for any
    // implementation that stops advancing through the schedule, including
    // `RECONNECT_BACKOFF_MS[0]`, which the regex-based test lets through.
    for (let i = 1; i < timers.delays.length; i += 1) {
      assert.ok(
        timers.delays[i]! > timers.delays[i - 1]!,
        `delay[${i}] (${timers.delays[i]}) must exceed delay[${i - 1}] (${timers.delays[i - 1]})`,
      );
    }
    assert.deepEqual(timers.delays, [...RECONNECT_BACKOFF_MS]);
  } finally {
    timers.restore();
  }
});

test("replay socket caps the delay instead of growing without bound", () => {
  const timers = recordTimers();
  try {
    const socket = newSocket();
    for (let attempt = 0; attempt < 20; attempt += 1) schedule(socket);

    const cap = RECONNECT_BACKOFF_MS[RECONNECT_BACKOFF_MS.length - 1];
    assert.equal(timers.delays.length, 20);
    assert.equal(
      new Set(timers.delays.slice(RECONNECT_BACKOFF_MS.length - 1)).size,
      1,
      "every delay past the schedule length must stay at the final entry",
    );
    assert.equal(timers.delays[19], cap);
  } finally {
    timers.restore();
  }
});

test("stopping the socket resets the backoff so the next session starts short", () => {
  const timers = recordTimers();
  try {
    const socket = newSocket();
    for (let attempt = 0; attempt < 3; attempt += 1) schedule(socket);
    assert.deepEqual(timers.delays, [1000, 2000, 5000]);

    // stop() clears the attempt counter; a later schedule must restart at 1000
    // rather than inheriting the long delay from the previous outage.
    socket.stop();
    timers.delays.length = 0;
    schedule(socket);
    assert.deepEqual(timers.delays, [1000]);
  } finally {
    timers.restore();
  }
});
