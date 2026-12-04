import assert from "node:assert/strict";
import test from "node:test";
import {
  PANE_HISTORY_MAX_ATTEMPTS,
  paneHistoryRetryDelayMs,
} from "../../src/components/chart/paneHistoryRetryPolicy";

test("pane history retry schedule keeps the existing progressive backoff and pane jitter", () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((attempt) => paneHistoryRetryDelayMs(attempt, 2)),
    [850, 2_050, 4_250, 10_250, 30_250],
  );
});

test("pane history retry budget includes one initial request and stops after five retries", () => {
  assert.equal(PANE_HISTORY_MAX_ATTEMPTS, 6);
  assert.equal(paneHistoryRetryDelayMs(5, 0), 30_000);
  assert.equal(paneHistoryRetryDelayMs(6, 0), null);
  assert.equal(paneHistoryRetryDelayMs(0, 0), null);
});
