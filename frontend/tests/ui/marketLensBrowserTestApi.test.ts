import assert from "node:assert/strict";
import test from "node:test";
import {
  createMarketLensBrowserTestApi,
  type MarketLensReadinessSnapshot,
} from "../../src/testing/marketLensTestApi";

function snapshot(
  overrides: Partial<MarketLensReadinessSnapshot> = {},
): MarketLensReadinessSnapshot {
  return {
    service: "marketlens",
    apiVersion: 1,
    appShell: "ready",
    chart: "pending",
    history: "pending",
    drawing: "pending",
    replay: "pending",
    historyError: null,
    harnesses: { chart: false, drawing: false, replay: false },
    ...overrides,
  };
}

test("browser test API returns a stable readiness snapshot", () => {
  const current = snapshot({
    chart: "ready",
    history: "loading",
    harnesses: { chart: true, drawing: false, replay: false },
  });
  const api = createMarketLensBrowserTestApi(() => current);

  assert.equal(api.version, 1);
  assert.deepEqual(api.snapshot(), current);
  assert.deepEqual(api.getHarnesses(), { chart: null, drawing: null, replay: null });
});

test("browser test API waits for the requested readiness state", async () => {
  let current = snapshot({ history: "loading" });
  const api = createMarketLensBrowserTestApi(() => current);
  const waiting = api.waitFor("history", { state: "ready", timeoutMs: 200 });
  setTimeout(() => {
    current = snapshot({ chart: "ready", history: "ready" });
  }, 10);

  const result = await waiting;
  assert.equal(result.history, "ready");
});

test("browser test API can wait for any explicitly accepted terminal state", async () => {
  const current = snapshot({ history: "empty" });
  const api = createMarketLensBrowserTestApi(() => current);

  assert.equal(
    (await api.waitFor("history", { state: ["ready", "empty", "error"] })).history,
    "empty",
  );
});

test("readiness timeout includes component, last state and safe error details", async () => {
  const api = createMarketLensBrowserTestApi(() =>
    snapshot({
      history: "error",
      historyError: "Binance request failed",
    }),
  );

  await assert.rejects(
    api.waitFor("history", { state: "ready", timeoutMs: 20 }),
    /history.*ready.*error.*Binance request failed/i,
  );
});

test("readiness fails immediately with the app error instead of waiting for timeout", async () => {
  let reads = 0;
  const api = createMarketLensBrowserTestApi(() => {
    reads += 1;
    return snapshot({ chart: "error", historyError: "chart bootstrap failed" });
  });

  await assert.rejects(
    api.waitFor("chart", { state: "ready", timeoutMs: 1_000 }),
    /chart.*failed.*chart bootstrap failed/i,
  );
  assert.equal(reads, 1, "terminal error should be reported without polling again");
});

