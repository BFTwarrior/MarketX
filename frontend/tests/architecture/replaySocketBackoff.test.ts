import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

/**
 * Guards the replay socket against regressing to a fixed-interval reconnect.
 *
 * The original defect (RACE-005) was two hard-coded delays - 1000ms on close and
 * 3000ms on a failed reconnect - retried forever. A backend outage therefore made
 * every open replay tab retry once per second, in lockstep, with no ceiling.
 *
 * These assertions are structural on purpose. The behaviour lives in WebSocket
 * callbacks and timers, which this repository cannot exercise without jsdom; a
 * pure-logic test would have to re-implement the scheduling instead of observing
 * it. Asserting on the source at least prevents the fixed delays from coming back.
 */

function source(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

const socketSource = source("src/services/replay/replaySocket.ts");

test("replay socket walks the shared reconnect backoff schedule", () => {
  assert.match(
    socketSource,
    /import\s*\{[^}]*\bRECONNECT_BACKOFF_MS\b[^}]*\}\s*from\s*["']@\/types\/marketData["']/s,
    "RECONNECT_BACKOFF_MS must be imported from the shared market-data types",
  );
  assert.match(
    socketSource,
    /\bRECONNECT_BACKOFF_MS\s*\[/,
    "the reconnect delay must be read out of the shared schedule",
  );
});

test("replay socket tracks consecutive attempts so the delay can grow", () => {
  assert.match(
    socketSource,
    /private\s+reconnectAttempt\s*=\s*0/,
    "an attempt counter is required for the schedule index to advance",
  );
  assert.match(
    socketSource,
    /this\.reconnectAttempt\s*\+=\s*1/,
    "the attempt counter must advance on every scheduled reconnect",
  );
  assert.match(
    socketSource,
    /this\.reconnectAttempt\s*=\s*0/,
    "the attempt counter must reset on a successful open",
  );
});

test("replay socket no longer reschedules with a hard-coded delay", () => {
  // The exact shapes the fix removed. Both must stay gone: a fixed delay on close
  // is what produced one request per second per tab during an outage.
  assert.doesNotMatch(
    socketSource,
    /setTimeout\(\s*\(\s*\)\s*=>\s*void\s+this\.reconnect\(\s*\)\s*,\s*\d+\s*\)/,
    "reconnect must go through scheduleReconnect(), not an inline fixed delay",
  );
  assert.doesNotMatch(
    socketSource,
    /reconnectTimer\s*=\s*setTimeout\([^)]*,\s*(?:1000|3000)\s*\)/s,
    "the removed 1000ms/3000ms reconnect delays must not reappear",
  );
});
