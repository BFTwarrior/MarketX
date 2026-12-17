import { deepStrictEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import {
  PublicExchangeProxyRuntime,
  PublicExchangeUpstreamError,
} from "../../src/services/market-data/publicExchangeProxyRuntime.ts";

const plan = {
  provider: "gate" as const,
  endpoint: "/api/v4/spot/tickers",
  upstream: new URL("https://api.gateio.ws/api/v4/spot/tickers"),
};

function streamOf(size: number, onCancel?: () => void) {
  let remaining = size;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (remaining === 0) return controller.close();
      const length = Math.min(remaining, 64 * 1024);
      remaining -= length;
      controller.enqueue(new Uint8Array(length));
    },
    cancel: onCancel,
  });
}

function endlessStream(onCancel: () => void) {
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(new Uint8Array(64 * 1024));
    },
    cancel: onCancel,
  });
}

test("runtime rejects a streamed response as soon as 16 MiB is exceeded", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(streamOf(16 * 1024 * 1024 + 1), {
    headers: { "content-type": "application/json" },
  }));
  const runtime = new PublicExchangeProxyRuntime({ maxConcurrent: 2 });

  await rejects(
    runtime.execute(plan),
    (error: unknown) => error instanceof PublicExchangeUpstreamError && error.kind === "too-large",
  );
});

test("runtime applies the body limit to Binance compaction input", async (t) => {
  let cancelled = false;
  t.mock.method(globalThis, "fetch", async () => new Response(
    endlessStream(() => { cancelled = true; }),
    { headers: { "content-type": "application/json" } },
  ));
  const runtime = new PublicExchangeProxyRuntime({ maxConcurrent: 2 });

  await rejects(runtime.execute({
    ...plan,
    provider: "binance",
    endpoint: "/api/v3/exchangeInfo",
    upstream: new URL("https://data-api.binance.vision/api/v3/exchangeInfo"),
  }));
  equal(cancelled, true);
});

test("runtime bounds concurrent upstream requests", async (t) => {
  let active = 0;
  let peak = 0;
  const releases: Array<() => void> = [];
  let started = 0;
  t.mock.method(globalThis, "fetch", async () => {
    active++;
    started++;
    peak = Math.max(peak, active);
    await new Promise<void>(resolve => releases.push(resolve));
    active--;
    return Response.json([]);
  });
  const runtime = new PublicExchangeProxyRuntime({ maxConcurrent: 2 });
  const requests = Array.from({ length: 4 }, () => runtime.execute(plan));
  for (let index = 0; index < 100 && started < 2; index++) {
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  equal(peak, 2);
  releases.shift()?.();
  for (let index = 0; index < 100 && started < 3; index++) {
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  releases.shift()?.();
  for (let index = 0; index < 100 && started < 4; index++) {
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  releases.shift()?.();
  await new Promise(resolve => setTimeout(resolve, 0));
  releases.shift()?.();
  await Promise.all(requests);
  equal(peak, 2);
});

test("runtime rejects requests when its active and pending limits are full", async (t) => {
  const releases: Array<() => void> = [];
  t.mock.method(globalThis, "fetch", async () => {
    await new Promise<void>(resolve => releases.push(resolve));
    return Response.json([]);
  });
  const runtime = new PublicExchangeProxyRuntime({ maxConcurrent: 1, maxPending: 1 });
  const active = runtime.execute(plan);
  for (let index = 0; index < 100 && releases.length < 1; index++) {
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  const waiting = runtime.execute(plan);
  await rejects(
    runtime.execute(plan),
    (error: unknown) => error instanceof PublicExchangeUpstreamError && error.kind === "busy",
  );
  releases.shift()?.();
  for (let index = 0; index < 100 && releases.length < 1; index++) {
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  releases.shift()?.();
  await Promise.all([active, waiting]);
});

test("runtime enforces its upstream timeout", async (t) => {
  t.mock.method(globalThis, "fetch", async (_address: URL, options?: RequestInit) => (
    await new Promise<Response>((_resolve, reject) => {
      options?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
    })
  ));
  const runtime = new PublicExchangeProxyRuntime({ timeoutMs: 5 });

  await rejects(
    runtime.execute(plan),
    (error: unknown) => error instanceof PublicExchangeUpstreamError && error.kind === "timeout",
  );
});

test("runtime returns compact Binance payloads after bounded streaming", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({
    symbols: [{
      symbol: "BTCUSDT",
      baseAsset: "BTC",
      quoteAsset: "USDT",
      status: "TRADING",
      isSpotTradingAllowed: true,
      filters: [
        { filterType: "PRICE_FILTER", tickSize: "0.01" },
        { filterType: "LOT_SIZE", stepSize: "0.1" },
      ],
    }],
  }));
  const runtime = new PublicExchangeProxyRuntime();

  const result = await runtime.execute({
    ...plan,
    provider: "binance",
    endpoint: "/api/v3/exchangeInfo",
    upstream: new URL("https://data-api.binance.vision/api/v3/exchangeInfo"),
  });

  equal(result.status, 200);
  equal(result.contentType, "application/json");
  deepStrictEqual(JSON.parse(new TextDecoder().decode(result.body)), {
    symbols: [{
      symbol: "BTCUSDT",
      baseAsset: "BTC",
      quoteAsset: "USDT",
      status: "TRADING",
      isSpotTradingAllowed: true,
      filters: [{ filterType: "PRICE_FILTER", tickSize: "0.01" }],
    }],
  });
});

test("runtime compacts Binance 24-hour ticker fields", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json([{
    symbol: "BTCUSDT",
    lastPrice: "101",
    priceChange: "1",
    priceChangePercent: "1",
    openPrice: "100",
    highPrice: "102",
    lowPrice: "99",
    volume: "5",
    quoteVolume: "500",
    bidPrice: "100.9",
    askPrice: "101.1",
    closeTime: 1700000000,
    prevClosePrice: "100",
    ignored: "large-field",
  }]));
  const runtime = new PublicExchangeProxyRuntime();
  const result = await runtime.execute({
    ...plan,
    provider: "binance",
    endpoint: "/api/v3/ticker/24hr",
    upstream: new URL("https://data-api.binance.vision/api/v3/ticker/24hr"),
  });

  const [ticker] = JSON.parse(new TextDecoder().decode(result.body)) as Array<Record<string, unknown>>;
  equal(ticker.symbol, "BTCUSDT");
  equal("ignored" in ticker, false);
});
