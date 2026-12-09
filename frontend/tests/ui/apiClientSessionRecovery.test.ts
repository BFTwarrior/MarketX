import assert from "node:assert/strict";
import { test } from "node:test";
import type { TestContext } from "node:test";

type ApiClientModule = typeof import("../../src/services/api/client.js");

interface MockBackendResponse {
  status: number;
  body?: unknown;
}

interface RecordedCall {
  method: string;
  path: string;
  credentials: RequestCredentials;
  body: unknown;
}

process.env.NEXT_PUBLIC_API_BASE_URL = "http://backend.test";

let clientPromise: Promise<ApiClientModule> | null = null;

function loadClient(): Promise<ApiClientModule> {
  clientPromise ??= import("../../src/services/api/client.js");
  return clientPromise;
}

function installFetchMock(
  t: TestContext,
  responses: MockBackendResponse[],
): { calls: RecordedCall[]; assertComplete: () => void } {
  const originalFetch = globalThis.fetch;
  const calls: RecordedCall[] = [];
  let index = 0;

  globalThis.fetch = (async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const text = await request.clone().text();
    const response = responses[index++];
    if (!response) throw new Error(`Unexpected fetch: ${request.method} ${request.url}`);
    calls.push({
      method: request.method,
      path: new URL(request.url).pathname,
      credentials: request.credentials,
      body: text ? JSON.parse(text) : null,
    });
    return new Response(JSON.stringify(response.body ?? {}), {
      status: response.status,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  return {
    calls,
    assertComplete: () => assert.equal(index, responses.length),
  };
}

function unauthorized(): MockBackendResponse {
  return { status: 401, body: { error: { code: "unauthorized", message: "unauthorized" } } };
}

test("401 silently bootstraps a guest cookie and retries the protected request once", async (t) => {
  const { getJson } = await loadClient();
  const mock = installFetchMock(t, [
    unauthorized(),
    { status: 200, body: { user: { id: "guest-1", isGuest: true }, isNewUser: false } },
    { status: 200, body: { theme: "dark" } },
  ]);

  assert.deepEqual(await getJson("settings"), { theme: "dark" });
  assert.deepEqual(mock.calls.map(({ method, path, body }) => [method, path, body]), [
    ["GET", "/api/v1/settings", null],
    ["POST", "/api/v1/auth/guest", null],
    ["GET", "/api/v1/settings", null],
  ]);
  assert.equal(mock.calls[0].credentials, "include");
  mock.assertComplete();
});

test("write helpers preserve their method and body after guest session recovery", async (t) => {
  const { postJson, putJson, patchJson, deleteJson } = await loadClient();
  const operations = [
    { run: () => postJson("pine-scripts", { name: "VSA" }), method: "POST", path: "/api/v1/pine-scripts", body: { name: "VSA" } },
    { run: () => putJson("pine-scripts/pine-1", { favorite: true }), method: "PUT", path: "/api/v1/pine-scripts/pine-1", body: { favorite: true } },
    { run: () => patchJson("settings", { ui: { theme: "dark" } }), method: "PATCH", path: "/api/v1/settings", body: { ui: { theme: "dark" } } },
    { run: () => deleteJson("pine-scripts/pine-1"), method: "DELETE", path: "/api/v1/pine-scripts/pine-1", body: null },
  ];
  const mock = installFetchMock(t, operations.flatMap((operation) => [
    unauthorized(),
    { status: 200, body: { user: { id: "guest-1", isGuest: true } } },
    { status: 200, body: { ok: operation.method } },
  ]));

  for (const operation of operations) assert.deepEqual(await operation.run(), { ok: operation.method });
  for (const [index, operation] of operations.entries()) {
    const offset = index * 3;
    assert.deepEqual(mock.calls.slice(offset, offset + 3).map(({ method, path }) => [method, path]), [
      [operation.method, operation.path],
      ["POST", "/api/v1/auth/guest"],
      [operation.method, operation.path],
    ]);
    assert.deepEqual(mock.calls[offset].body, operation.body);
    assert.deepEqual(mock.calls[offset + 2].body, operation.body);
  }
  mock.assertComplete();
});

test("guest bootstrap sends no client identity and is a single cookie-backed request", async (t) => {
  const { bootstrapGuestSession } = await loadClient();
  const mock = installFetchMock(t, [
    { status: 200, body: { user: { id: "guest-1", isGuest: true }, isNewUser: false } },
  ]);
  const result = await bootstrapGuestSession<{ user: { id: string; isGuest: boolean } }>();
  assert.equal(result.user.id, "guest-1");
  assert.equal(result.user.isGuest, true);
  assert.equal(mock.calls[0].method, "POST");
  assert.equal(mock.calls[0].path, "/api/v1/auth/guest");
  assert.equal(mock.calls[0].body, null);
  assert.equal(mock.calls[0].credentials, "include");
  mock.assertComplete();
});

test("guest and legacy auth endpoints do not recursively bootstrap", async (t) => {
  const { postJson } = await loadClient();
  const mock = installFetchMock(t, [unauthorized(), unauthorized(), unauthorized()]);

  for (const path of ["auth/guest", "auth/google", "auth/session"]) {
    await assert.rejects(() => postJson(path), { name: "ApiError", status: 401 });
  }
  assert.deepEqual(mock.calls.map(({ method, path }) => [method, path]), [
    ["POST", "/api/v1/auth/guest"],
    ["POST", "/api/v1/auth/google"],
    ["POST", "/api/v1/auth/session"],
  ]);
  mock.assertComplete();
});
