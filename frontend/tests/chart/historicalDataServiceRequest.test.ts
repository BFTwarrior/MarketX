import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import type { HistoricalDataService as HistoricalDataServiceType } from "../../src/services/market-data/HistoricalDataService";
import type { HistoryRequest } from "../../src/types";

type ResolveFilename = (request: string, parent: unknown, isMain: boolean, options?: unknown) => string;
const moduleLoader = Module as unknown as { _resolveFilename: ResolveFilename };
const originalResolveFilename = moduleLoader._resolveFilename.bind(Module);
moduleLoader._resolveFilename = (request, parent, isMain, options) =>
  originalResolveFilename(
    request.startsWith("@/") ? path.resolve(__dirname, "../../src", request.slice(2)) : request,
    parent,
    isMain,
    options,
  );
const { HistoricalDataService } = require("../../src/services/market-data/HistoricalDataService") as {
  HistoricalDataService: new (options?: Record<string, unknown>) => HistoricalDataServiceType;
};

const request: HistoryRequest = {
  symbol: "BINANCE:BTCUSDT",
  timeframe: "15m",
  limit: 1,
};

function deferredFetch(): { fetcher: typeof fetch; getSignal: () => AbortSignal | undefined } {
  let signal: AbortSignal | undefined;
  return {
    fetcher: ((_input: RequestInfo | URL, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        signal?.addEventListener("abort", () => reject(signal?.reason ?? new DOMException("Aborted", "AbortError")), { once: true });
      });
    }) as typeof fetch,
    getSignal: () => signal,
  };
}

test("Binance history forwards caller abort and settles when symbol changes", async () => {
  const originalFetch = globalThis.fetch;
  const deferred = deferredFetch();
  globalThis.fetch = deferred.fetcher;
  try {
    const controller = new AbortController();
    const service = new HistoricalDataService();
    const pending = service.loadHistoryPage(request, { signal: controller.signal });
    await new Promise((resolve) => setTimeout(resolve, 0));
    controller.abort();
    const result = await Promise.race([
      pending.then(() => ({ kind: "resolved" as const }), (error: unknown) => ({ kind: "error" as const, error })),
      new Promise<{ kind: "pending" }>((resolve) => setTimeout(() => resolve({ kind: "pending" }), 60)),
    ]);
    assert.equal(deferred.getSignal()?.aborted, true);
    assert.equal(result.kind, "error");
    if (result.kind === "error") assert.equal((result.error as Error).name, "AbortError");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Binance history does not issue a request for an already-aborted selection", async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error("fetch must not run after cancellation");
  }) as typeof fetch;
  try {
    const controller = new AbortController();
    controller.abort(new DOMException("Symbol changed", "AbortError"));
    const service = new HistoricalDataService();
    await assert.rejects(
      service.loadHistoryPage(request, { signal: controller.signal }),
      { name: "AbortError" },
    );
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Binance history times out and rejects instead of keeping the chart loading", async () => {
  const originalFetch = globalThis.fetch;
  const deferred = deferredFetch();
  globalThis.fetch = deferred.fetcher;
  try {
    const service = new HistoricalDataService({ binanceRequestTimeoutMs: 15 });
    const result = await Promise.race([
      service.loadHistoryPage(request).then(
        () => ({ kind: "resolved" as const }),
        (error: unknown) => ({ kind: "error" as const, error }),
      ),
      new Promise<{ kind: "pending" }>((resolve) => setTimeout(() => resolve({ kind: "pending" }), 80)),
    ]);
    assert.equal(deferred.getSignal()?.aborted, true);
    assert.equal(result.kind, "error");
    if (result.kind === "error") assert.match((result.error as Error).message, /timed out/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Binance history uses the public data mirror that is not subject to API-domain 451 restrictions", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    requestedUrl = input instanceof Request ? input.url : String(input);
    return {
      ok: true,
      status: 200,
      json: async () => [[1_700_000_000_000, "100", "105", "99", "103", "12"]],
    } as Response;
  }) as typeof fetch;
  try {
    const service = new HistoricalDataService({ binanceRequestTimeoutMs: 100 });
    const result = await service.loadHistoryPage(request);
    assert.equal(new URL(requestedUrl).origin, "https://data-api.binance.vision");
    assert.equal(new URL(requestedUrl).pathname, "/api/v3/klines");
    assert.equal(result.candles.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Binance history still parses a successful response with a cancellable request", async () => {
  const originalFetch = globalThis.fetch;
  let signal: AbortSignal | undefined;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    signal = init?.signal ?? undefined;
    return {
      ok: true,
      status: 200,
      json: async () => [[1_700_000_000_000, "100", "105", "99", "103", "12"]],
    } as Response;
  }) as typeof fetch;
  try {
    const service = new HistoricalDataService({ binanceRequestTimeoutMs: 100 });
    const result = await service.loadHistoryPage(request);
    assert.equal(signal instanceof AbortSignal, true);
    assert.equal(result.candles.length, 1);
    assert.equal(result.candles[0].close, 103);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
