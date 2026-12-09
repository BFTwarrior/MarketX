import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

import { nextGapAction, reconcileFilledGaps } from "../../src/services/market-data/candleSeries";

/**
 * RACE-002 regression coverage.
 *
 * The defect: the gap-backfill effect depended on `liveCandles`, so every new
 * candle restarted it. The cleanup aborted the in-flight history request, but the
 * gap key had already been recorded as backfilled, so the cleared gap was never
 * requested again for the rest of that symbol/timeframe selection.
 *
 * Coverage is split in two, and the split matters:
 *
 *  - The state transitions of `nextGapAction` are pure and tested behaviourally.
 *  - The actual defect - "the effect restarts on every candle" - is a dependency
 *    array fact that no pure function can express, so it is a source assertion.
 *    That assertion is the only one here that fails against the old code.
 */

const GAP_KEY = "BINANCE:BTCUSDT|1d|1700000000|1700086400";

function source(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

// ---------------------------------------------------------------------------
// State transitions (behavioural)
// ---------------------------------------------------------------------------

test("an unknown gap is requested", () => {
  assert.equal(nextGapAction(new Set(), new Set(), GAP_KEY), "request");
});

test("a gap already in flight is not requested a second time", () => {
  assert.equal(
    nextGapAction(new Set(), new Set([GAP_KEY]), GAP_KEY),
    "skip-inflight",
  );
});

test("a filled gap is never requested again", () => {
  assert.equal(
    nextGapAction(new Set([GAP_KEY]), new Set(), GAP_KEY),
    "skip-filled",
  );
});

test("after an abort removes the in-flight marker the gap becomes retryable", () => {
  const filled = new Set<string>();
  const inFlight = new Set<string>([GAP_KEY]);

  // While the request runs the gap is suppressed.
  assert.equal(nextGapAction(filled, inFlight, GAP_KEY), "skip-inflight");

  // The effect cleanup aborts and must drop the marker. An abort is not a
  // permanent failure, so the gap has to stay retryable - otherwise the gap is
  // stranded forever and this is the original defect in a different shape.
  inFlight.delete(GAP_KEY);
  assert.equal(nextGapAction(filled, inFlight, GAP_KEY), "request");
});

test("a successful request marks the gap filled and it stops being requested", () => {
  const filled = new Set<string>();
  const inFlight = new Set<string>([GAP_KEY]);

  inFlight.delete(GAP_KEY); // settle
  filled.add(GAP_KEY); // applied response

  assert.equal(nextGapAction(filled, inFlight, GAP_KEY), "skip-filled");
});

test("a failed request leaves the gap retryable", () => {
  const filled = new Set<string>();
  const inFlight = new Set<string>([GAP_KEY]);

  inFlight.delete(GAP_KEY); // settle on failure
  // filled is NOT touched: nothing was repaired.

  assert.equal(nextGapAction(filled, inFlight, GAP_KEY), "request");
});

// ---------------------------------------------------------------------------
// Storm guard (behavioural model of one request in flight)
// ---------------------------------------------------------------------------

test("re-evaluating an unchanged in-flight gap requests it only once", () => {
  const filled = new Set<string>();
  const inFlight = new Set<string>();
  let requests = 0;

  // Stands in for N renders caused by N new candles while the gap identity does
  // not change.
  for (let render = 0; render < 20; render += 1) {
    if (nextGapAction(filled, inFlight, GAP_KEY) === "request") {
      requests += 1;
      inFlight.add(GAP_KEY);
    }
  }

  assert.equal(requests, 1, "twenty evaluations of one gap must issue one request");
});

// ---------------------------------------------------------------------------
// The actual defect: the effect must not depend on liveCandles
// ---------------------------------------------------------------------------

test("the gap backfill effect does not restart on every new candle", () => {
  const hook = source("src/hooks/useMarketData.ts");

  assert.match(
    hook,
    /const recentGapKey = useMemo\(/,
    "the gap identity must be memoised so it can be depended on",
  );

  // Anchor on the effect itself, not on the useMemo above it: both end with
  // `}, [...]);` and an earlier version of this assertion matched the useMemo's
  // dependency list, which legitimately contains liveCandles. That made the test
  // check the wrong array - the same class of mistake as asserting on a shape
  // that cannot fail.
  const effect = hook.match(
    /nextGapAction\(filledGapsRef[\s\S]*?\n {2}\}, (\[[^\]]*\])\);/,
  );
  assert.ok(effect, "gap backfill effect not found - update this assertion if it moved");
  const deps = effect[1];

  assert.match(deps, /\brecentGapKey\b/, "the effect must depend on the gap identity");
  assert.doesNotMatch(
    deps,
    /\bliveCandles\b/,
    "the effect must not depend on liveCandles: every new candle would restart the repair and abort the request",
  );
});

// ---------------------------------------------------------------------------
// Filled-gap bookkeeping must not grow without bound
// ---------------------------------------------------------------------------

test("the filled-gap record is cleared once no gap remains", () => {
  const filled = new Set<string>(["A|1m|1|2", "A|1m|5|6"]);

  reconcileFilledGaps(filled, null);

  // Leaving these behind leaks one string per repaired gap for the lifetime of a
  // selection: nextGapAction can never be asked about them again, because the
  // effect returns early on a null gap identity.
  assert.equal(filled.size, 0, "a closed gap must not leave a permanent entry");
});

test("the filled-gap record survives while a gap is still present", () => {
  const filled = new Set<string>(["A|1m|1|2"]);

  reconcileFilledGaps(filled, "A|1m|5|6");

  // A different gap being open says nothing about whether the earlier one was
  // repaired, so its record has to stay.
  assert.deepEqual([...filled], ["A|1m|1|2"]);
});

test("the gap effect actually reconciles the filled-gap record", () => {
  const hook = source("src/hooks/useMarketData.ts");

  // The two tests above prove the helper's semantics; this one proves the effect
  // uses it. Without this pair, a correct helper that nobody calls would look
  // like coverage.
  assert.match(
    hook,
    /reconcileFilledGaps\(filledGapsRef\.current, recentGapKey\)/,
    "the effect must reconcile filled gaps before deciding whether to request",
  );
});
