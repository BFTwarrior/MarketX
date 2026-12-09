import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

/**
 * Guards the bfcache restore path for the drawing upload queue.
 *
 * The defect (RACE-003) was one-sided lifecycle handling: `pagehide` cancelled
 * the queue's retry/send timer, but nothing restarted it on `pageshow`. A bfcache
 * restore is not a reload - no module evaluation, no hydrate, no load path - so
 * the cancelled timer stayed cancelled and drawings already queued were never
 * sent until the user happened to switch symbols.
 *
 * These are structural assertions because the behaviour depends on browser
 * lifecycle events that this repository cannot dispatch without jsdom.
 */

function source(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

const chartStoreSource = source("src/store/chartStore.ts");
const queueSource = source(
  "src/components/chart/drawing/persistence/DrawingSyncQueue.ts",
);

test("the drawing queue stays paused on pagehide", () => {
  // The original behaviour must be preserved: a timer firing into a frozen
  // document is worse than a delayed send.
  assert.match(
    chartStoreSource,
    /addEventListener\(\s*["']pagehide["']/,
    "pagehide must still cancel the queue timer",
  );
  assert.match(
    chartStoreSource,
    /drawingSyncQueue\.preserveAndCancel\(\)/,
    "pagehide must still call preserveAndCancel()",
  );
});

test("the drawing queue resumes on pageshow", () => {
  assert.match(
    chartStoreSource,
    /addEventListener\(\s*["']pageshow["']/,
    "a pageshow listener is required to restart the queue after bfcache restore",
  );
  assert.match(
    chartStoreSource,
    /addEventListener\(\s*["']pageshow["'][\s\S]{0,200}?drawingSyncQueue\.resume\(\)/,
    "the pageshow listener must call resume() so queued uploads are retried",
  );
});

test("resume() is a no-op on an empty queue, so pageshow can call it unconditionally", () => {
  // This is what makes the fix safe on a normal first load, where pageshow also
  // fires but there is nothing queued.
  assert.match(
    queueSource,
    /resume\(\)\s*:\s*void\s*\{[^}]*?if\s*\(\s*this\.size\s*>\s*0\s*\)/s,
    "resume() must guard on queue size before scheduling",
  );
});
