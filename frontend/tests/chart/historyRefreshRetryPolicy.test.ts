import assert from "node:assert/strict";
import test from "node:test";
import { resolveHistoryRefreshRetry } from "../../src/services/market-data/historyRefreshRetryPolicy";

const RETRY_DELAYS = [1_000, 3_000] as const;

test("MT5 active history refresh retries twice with bounded delays", () => {
  assert.deepEqual(resolveHistoryRefreshRetry(0, RETRY_DELAYS, false), {
    delayMs: 1_000,
    terminalFailure: false,
  });
  assert.deepEqual(resolveHistoryRefreshRetry(1, RETRY_DELAYS, false), {
    delayMs: 3_000,
    terminalFailure: false,
  });
});

test("cold MT5 history stops loading after its retry budget is exhausted", () => {
  assert.deepEqual(resolveHistoryRefreshRetry(2, RETRY_DELAYS, false), {
    delayMs: null,
    terminalFailure: true,
  });
});

test("background refresh failures do not turn a usable cached chart into a terminal error", () => {
  assert.deepEqual(resolveHistoryRefreshRetry(2, RETRY_DELAYS, true), {
    delayMs: null,
    terminalFailure: false,
  });
});
