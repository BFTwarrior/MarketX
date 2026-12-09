import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import Module from "node:module";
import path from "node:path";
import test from "node:test";

type ResolveFilename = (
  request: string,
  parent: unknown,
  isMain: boolean,
  options?: unknown,
) => string;

const moduleLoader = Module as unknown as { _resolveFilename: ResolveFilename };
const originalResolveFilename = moduleLoader._resolveFilename.bind(Module);
moduleLoader._resolveFilename = (request, parent, isMain, options) =>
  originalResolveFilename(
    request.startsWith("@/")
      ? path.resolve(__dirname, "../../src", request.slice(2))
      : request,
    parent,
    isMain,
    options,
  );

const { HistoricalDataService } = require(
  "../../src/services/market-data/HistoricalDataService",
) as typeof import("../../src/services/market-data/HistoricalDataService");
const { HistoryRequestFlightPool } = require(
  "../../src/services/market-data/historyRequestFlight",
) as typeof import("../../src/services/market-data/historyRequestFlight");

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const cloneArray = <T>(value: T[]) => value.map((item) => structuredClone(item));

test("synchronous cancellation during start handles the internal flight rejection", () => {
  const helperPath = path.resolve(
    __dirname,
    "../../src/services/market-data/historyRequestFlight.js",
  );
  const child = `
    const { HistoryRequestFlightPool } = require(process.argv[1]);
    const controller = new AbortController();
    const result = new HistoryRequestFlightPool().run(
      "sync-abort",
      controller.signal,
      () => {
        controller.abort();
        return Promise.reject(new Error("flight rejected after abort"));
      },
      (value) => value,
    );
    result.catch((error) => {
      if (error?.name !== "AbortError") process.exitCode = 2;
    });
    setTimeout(() => {}, 25);
  `;

  assert.doesNotThrow(() =>
    execFileSync(process.execPath, ["-e", child, helperPath], {
      encoding: "utf8",
      timeout: 2_000,
    }),
  );
});

test("same-key consumers share immediate work and receive independent result clones", async () => {
  const pool = new HistoryRequestFlightPool();
  const gate = deferred<{ items: Array<{ value: number }> }>();
  let starts = 0;
  const start = () => {
    starts += 1;
    return gate.promise;
  };
  const clone = (value: { items: Array<{ value: number }> }) => ({
    items: cloneArray(value.items),
  });

  const first = pool.run("same", undefined, start, clone);
  const second = pool.run("same", undefined, start, clone);
  assert.equal(starts, 1, "the request must start synchronously on the first call");
  gate.resolve({ items: [{ value: 7 }] });

  const [left, right] = await Promise.all([first, second]);
  assert.deepEqual(left, right);
  assert.notStrictEqual(left.items, right.items);
  assert.notStrictEqual(left.items[0], right.items[0]);
  left.items[0]!.value = 99;
  assert.equal(right.items[0]!.value, 7);
});

test("a caller canceled before joining never starts a request", async () => {
  const pool = new HistoryRequestFlightPool();
  const controller = new AbortController();
  controller.abort();
  let starts = 0;
  const request = pool.run(
    "pre-aborted",
    controller.signal,
    async () => {
      starts += 1;
      return 1;
    },
    (value) => value,
  );
  await assert.rejects(request, { name: "AbortError" });
  assert.equal(starts, 0);
});

test("registers the key before starting work so reentrant callers still join", async () => {
  const pool = new HistoryRequestFlightPool();
  let starts = 0;
  let reentrant!: Promise<number>;
  const clone = (value: number) => value;
  const first = pool.run(
    "reentrant",
    undefined,
    () => {
      starts += 1;
      reentrant = pool.run(
        "reentrant",
        undefined,
        () => {
          starts += 1;
          return Promise.resolve(2);
        },
        clone,
      );
      return Promise.resolve(1);
    },
    clone,
  );
  assert.equal(starts, 1);
  assert.deepEqual(await Promise.all([first, reentrant]), [1, 1]);
});

test("different keys run independently and a full pool bypasses without queueing", async () => {
  const pool = new HistoryRequestFlightPool(2);
  const gates = [deferred<number>(), deferred<number>(), deferred<number>()];
  let starts = 0;
  const start = () => gates[starts++]!.promise;
  const clone = (value: number) => value;

  const first = pool.run("a", undefined, start, clone);
  const second = pool.run("b", undefined, start, clone);
  const overflow = pool.run("c", undefined, start, clone);
  assert.equal(starts, 3, "overflow work starts immediately instead of waiting for a slot");
  const joined = pool.run("a", undefined, start, clone);
  assert.equal(starts, 3, "existing keys remain joinable at capacity");

  gates[0]!.resolve(1);
  gates[1]!.resolve(2);
  gates[2]!.resolve(3);
  assert.deepEqual(await Promise.all([first, second, overflow, joined]), [1, 2, 3, 1]);
});

test("canceling one consumer leaves the shared request alive for the other", async () => {
  const pool = new HistoryRequestFlightPool();
  const gate = deferred<number>();
  const controller = new AbortController();
  let starts = 0;
  let underlyingSignal: AbortSignal | undefined;
  const start = (signal: AbortSignal) => {
    starts += 1;
    underlyingSignal = signal;
    return gate.promise;
  };
  const canceled = pool.run("shared", controller.signal, start, (value) => value);
  const canceledResult = assert.rejects(canceled, { name: "AbortError" });
  const survivor = pool.run("shared", undefined, start, (value) => value);

  controller.abort();
  await canceledResult;
  assert.equal(underlyingSignal?.aborted, false);
  assert.equal(starts, 1);
  gate.resolve(42);
  assert.equal(await survivor, 42);
});

test("last cancellation aborts and detaches old flight without deleting a replacement", async () => {
  const pool = new HistoryRequestFlightPool();
  const oldGate = deferred<number>();
  const newGate = deferred<number>();
  const controller = new AbortController();
  let starts = 0;
  let oldSignal: AbortSignal | undefined;
  const oldRequest = pool.run(
    "reused",
    controller.signal,
    (signal) => {
      starts += 1;
      oldSignal = signal;
      return oldGate.promise;
    },
    (value) => value,
  );
  const oldResult = assert.rejects(oldRequest, { name: "AbortError" });
  controller.abort();
  await oldResult;
  assert.equal(oldSignal?.aborted, true);

  const replacement = pool.run(
    "reused",
    undefined,
    () => {
      starts += 1;
      return newGate.promise;
    },
    (value) => value,
  );
  oldGate.resolve(-1);
  await new Promise<void>((resolve) => setImmediate(resolve));
  const replacementJoin = pool.run(
    "reused",
    undefined,
    () => {
      starts += 1;
      return Promise.resolve(-2);
    },
    (value) => value,
  );
  assert.equal(starts, 2, "settling the old flight must not remove its replacement");
  newGate.resolve(9);
  assert.deepEqual(await Promise.all([replacement, replacementJoin]), [9, 9]);
});

test("a failed flight is released so a later request can retry", async () => {
  const pool = new HistoryRequestFlightPool();
  let starts = 0;
  const first = pool.run(
    "retry",
    undefined,
    () => {
      starts += 1;
      return Promise.reject(new Error("network failed"));
    },
    (value: number) => value,
  );
  await assert.rejects(first, /network failed/);
  const second = pool.run(
    "retry",
    undefined,
    () => {
      starts += 1;
      return Promise.resolve(5);
    },
    (value: number) => value,
  );
  assert.equal(await second, 5);
  assert.equal(starts, 2);
});

test("Binance history page fetches coalesce through HistoricalDataService", async () => {
  const service = new HistoricalDataService();
  const originalFetch = globalThis.fetch;
  const gate = deferred<void>();
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    await gate.promise;
    return new Response(JSON.stringify([[1_800_000_000_000, "1", "2", "0.5", "1.5", "3", 1_800_000_059_999]]));
  };
  try {
    const request = { symbol: "BINANCE:FLIGHT-A", timeframe: "1m" as const, limit: 1 };
    const first = service.loadHistoryPage(request);
    const second = service.loadHistoryPage(request);
    assert.equal(calls, 1, "the production history path must share one REST page fetch");
    gate.resolve();

    const [left, right] = await Promise.all([first, second]);
    assert.deepEqual(left.candles, right.candles);
    assert.notStrictEqual(left.candles, right.candles);
    assert.notStrictEqual(left.candles[0], right.candles[0]);
    left.candles[0]!.close = 99;
    assert.equal(right.candles[0]!.close, 1.5);
    await service.loadHistoryPage(request);
    assert.equal(calls, 2, "settled results must not be retained as a response cache");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("HistoricalDataService aborts shared fetch only after its final caller leaves", async () => {
  const service = new HistoricalDataService();
  const originalFetch = globalThis.fetch;
  const fetchAborted = deferred<void>();
  const firstController = new AbortController();
  const secondController = new AbortController();
  let calls = 0;
  let fetchSignal: AbortSignal | undefined;
  globalThis.fetch = async (_input, init) => {
    calls += 1;
    fetchSignal = init?.signal as AbortSignal | undefined;
    return new Promise<Response>((_resolve, reject) => {
      const onAbort = () => {
        fetchAborted.resolve();
        reject(fetchSignal?.reason ?? new DOMException("Aborted", "AbortError"));
      };
      fetchSignal?.addEventListener("abort", onAbort, { once: true });
      if (fetchSignal?.aborted) onAbort();
    });
  };
  try {
    const request = { symbol: "BINANCE:FLIGHT-CANCEL", timeframe: "1m" as const, limit: 1 };
    const first = service.loadHistoryPage(request, { signal: firstController.signal });
    const second = service.loadHistoryPage(request, { signal: secondController.signal });
    const firstRejected = assert.rejects(first, { name: "AbortError" });
    firstController.abort();
    await firstRejected;
    assert.equal(calls, 1);
    assert.equal(fetchSignal?.aborted, false);

    const secondRejected = assert.rejects(second, { name: "AbortError" });
    secondController.abort();
    await secondRejected;
    await fetchAborted.promise;
    assert.equal(fetchSignal?.aborted, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("different Binance history page keys are not coalesced", async () => {
  const service = new HistoricalDataService();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify([[1_800_000_000_000, "1", "2", "0.5", "1.5", "3", 1_800_000_059_999]]));
  };
  try {
    const [first, second] = await Promise.all([
      service.loadHistoryPage({ symbol: "BINANCE:FLIGHT-A", timeframe: "1m", limit: 1 }),
      service.loadHistoryPage({ symbol: "BINANCE:FLIGHT-B", timeframe: "1m", limit: 1 }),
    ]);
    assert.equal(calls, 2);
    assert.equal(first.candles.length, 1);
    assert.equal(second.candles.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("separate HistoricalDataService instances keep their flights isolated", async () => {
  const firstService = new HistoricalDataService();
  const secondService = new HistoricalDataService();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify([[1_800_000_000_000, "1", "2", "0.5", "1.5", "3", 1_800_000_059_999]]));
  };
  try {
    const request = { symbol: "BINANCE:FLIGHT-INSTANCE", timeframe: "1m" as const, limit: 1 };
    const first = firstService.loadHistoryPage(request);
    const second = secondService.loadHistoryPage(request);
    assert.equal(calls, 2);
    await Promise.all([first, second]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Binance page keys distinguish timeframe, page limit, cursor, and refresh", async () => {
  const service = new HistoricalDataService();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify([[1_800_000_000_000, "1", "2", "0.5", "1.5", "3", 1_800_000_059_999]]));
  };
  try {
    const symbol = "BINANCE:FLIGHT-KEYS";
    await Promise.all([
      service.loadHistoryPage({ symbol, timeframe: "1m", limit: 1, before: 1_800_000_060, refresh: false }),
      service.loadHistoryPage({ symbol, timeframe: "5m", limit: 1, before: 1_800_000_060, refresh: false }),
      service.loadHistoryPage({ symbol, timeframe: "1m", limit: 2, before: 1_800_000_060, refresh: false }),
      service.loadHistoryPage({ symbol, timeframe: "1m", limit: 1, before: 1_800_000_120, refresh: false }),
      service.loadHistoryPage({ symbol, timeframe: "1m", limit: 1, before: 1_800_000_060, refresh: true }),
    ]);
    assert.equal(calls, 5);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
