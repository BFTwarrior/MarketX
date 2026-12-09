import assert from "node:assert/strict";
import test from "node:test";

const { proxyCustomMarketData, CustomDataProxyError, isStrictSameOrigin } = require("../../src/server/customDataProxy") as typeof import("../../src/server/customDataProxy");

const request = {
  endpoint: "https://feed.example.com/market",
  token: "memory-only-secret",
  symbol: "CUSTOM:DEMO:ABC",
  timeframe: "1m",
  limit: 250,
  before: 1_700_000_000,
};

const publicAddresses = [
  { address: "203.0.114.10", family: 4 as const },
];

test("pins a validated public DNS address and appends the standard query with Bearer auth", async () => {
  let captured: { url: URL; token?: string; address: string; timeoutMs: number; maxBytes: number } | undefined;
  const payload = { candles: [] };
  const result = await proxyCustomMarketData(request, {
    resolveAddresses: async () => publicAddresses,
    requestPinned: async (url, options) => {
      captured = { url, ...options };
      return { status: 200, headers: {}, body: new TextEncoder().encode(JSON.stringify(payload)) };
    },
  });
  assert.deepEqual(result, payload);
  assert.ok(captured);
  assert.equal(captured.url.searchParams.get("symbol"), request.symbol);
  assert.equal(captured.url.searchParams.get("timeframe"), request.timeframe);
  assert.equal(captured.url.searchParams.get("limit"), "250");
  assert.equal(captured.url.searchParams.get("before"), "1700000000");
  assert.equal(captured.token, request.token);
  assert.equal(captured.address, "203.0.114.10");
  assert.equal(captured.timeoutMs, 8_000);
  assert.equal(captured.maxBytes, 1_048_576);
});

test("accepts a public IPv6 DNS answer and pins it for the request", async () => {
  let capturedAddress = "";
  await proxyCustomMarketData({ ...request, endpoint: "https://v6-feed.example.com/market" }, {
    resolveAddresses: async () => [{ address: "2001:4860:4860::8888", family: 6 }],
    requestPinned: async (_url, options) => {
      capturedAddress = options.address;
      return { status: 200, headers: {}, body: new TextEncoder().encode('{"candles":[]}') };
    },
  });
  assert.equal(capturedAddress, "2001:4860:4860::8888");
});

test("rejects a DNS answer set containing any private address before making a request", async () => {
  let requested = false;
  await assert.rejects(
    proxyCustomMarketData(request, {
      resolveAddresses: async () => [
        { address: "203.0.114.10", family: 4 as const },
        { address: "10.0.0.7", family: 4 as const },
      ],
      requestPinned: async () => { requested = true; return { status: 200, headers: {}, body: new Uint8Array() }; },
    }),
    (error: unknown) => error instanceof CustomDataProxyError && error.status === 400,
  );
  assert.equal(requested, false);
});

test("rejects loopback and private IP literals before making a request", async () => {
  let requested = false;
  for (const endpoint of [
    "https://127.0.0.1/feed",
    "https://10.0.0.9/feed",
    "https://[::1]/feed",
    "https://[fd00::1]/feed",
    "https://[2001:db8::1]/feed",
  ]) {
    await assert.rejects(proxyCustomMarketData({ ...request, endpoint }, {
      resolveAddresses: async (hostname) => [{
        address: hostname,
        family: hostname.includes(":") ? 6 as const : 4 as const,
      }],
      requestPinned: async () => { requested = true; return { status: 200, headers: {}, body: new Uint8Array() }; },
    }), (error: unknown) => error instanceof CustomDataProxyError && error.status === 400);
  }
  assert.equal(requested, false);
});

test("rejects credentials, fragments, non-HTTPS targets, and redirect responses", async () => {
  for (const endpoint of [
    "https://user:pass@feed.example.com/market",
    "https://@feed.example.com/market",
    "https://feed.example.com/market#fragment",
    "https://feed.example.com/market#",
    "https://feed.example.com/market?",
    "http://feed.example.com/market",
  ]) {
    await assert.rejects(proxyCustomMarketData({ ...request, endpoint }, {
      resolveAddresses: async () => publicAddresses,
      requestPinned: async () => ({ status: 200, headers: {}, body: new Uint8Array() }),
    }), CustomDataProxyError);
  }
  await assert.rejects(proxyCustomMarketData(request, {
    resolveAddresses: async () => publicAddresses,
    requestPinned: async () => ({ status: 302, headers: { location: "https://attacker.example/" }, body: new Uint8Array() }),
  }), (error: unknown) => error instanceof CustomDataProxyError && error.status === 502);
});

test("bounds response size, request parameters, and upstream failures", async () => {
  await assert.rejects(proxyCustomMarketData(request, {
    resolveAddresses: async () => publicAddresses,
    requestPinned: async () => ({ status: 200, headers: {}, body: new Uint8Array(1_048_577) }),
  }), (error: unknown) => error instanceof CustomDataProxyError && error.status === 502);

  for (const invalid of [
    { ...request, limit: 0 },
    { ...request, limit: 5_001 },
    { ...request, before: Number.NaN },
    { ...request, timeframe: "arbitrary" },
    { ...request, symbol: "" },
  ]) {
    await assert.rejects(proxyCustomMarketData(invalid, {
      resolveAddresses: async () => publicAddresses,
      requestPinned: async () => ({ status: 200, headers: {}, body: new Uint8Array() }),
    }), (error: unknown) => error instanceof CustomDataProxyError && error.status === 400);
  }

  await assert.rejects(proxyCustomMarketData(request, {
    resolveAddresses: async () => publicAddresses,
    requestPinned: async () => { throw new Error("upstream failed"); },
  }), (error: unknown) => error instanceof CustomDataProxyError && error.status === 502 && !error.message.includes(request.token!));
});

test("allows HTTP loopback fixtures only outside production", async () => {
  const previous = process.env.NODE_ENV;
  Reflect.set(process.env, "NODE_ENV", "development");
  try {
    let capturedUrl: URL | undefined;
    await proxyCustomMarketData({ ...request, endpoint: "http://127.0.0.1:8765/feed", token: undefined }, {
      resolveAddresses: async () => { throw new Error("loopback must bypass public DNS"); },
      requestPinned: async (url) => {
        capturedUrl = url;
        return { status: 200, headers: {}, body: new TextEncoder().encode('{"candles":[]}') };
      },
    });
    assert.equal(capturedUrl?.hostname, "127.0.0.1");
  } finally {
    if (previous === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", previous);
  }

  Reflect.set(process.env, "NODE_ENV", "production");
  try {
    await assert.rejects(proxyCustomMarketData({ ...request, endpoint: "http://localhost:8765/feed" }, {
      resolveAddresses: async () => [],
      requestPinned: async () => ({ status: 200, headers: {}, body: new Uint8Array() }),
    }), (error: unknown) => error instanceof CustomDataProxyError && error.status === 400);
  } finally {
    if (previous === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", previous);
  }
});

test("requires an exact same-origin header and rejects missing or decorated origins", () => {
  assert.equal(isStrictSameOrigin("https://terminal.example", "https://terminal.example"), true);
  assert.equal(isStrictSameOrigin("https://terminal.example/", "https://terminal.example"), true);
  assert.equal(isStrictSameOrigin(null, "https://terminal.example"), false);
  assert.equal(isStrictSameOrigin("https://evil.example", "https://terminal.example"), false);
  assert.equal(isStrictSameOrigin("https://terminal.example.attacker.test", "https://terminal.example"), false);
  assert.equal(isStrictSameOrigin("https://terminal.example/path", "https://terminal.example"), false);
  assert.equal(isStrictSameOrigin("null", "https://terminal.example"), false);
});
