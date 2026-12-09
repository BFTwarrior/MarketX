import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";

import { requirePushUser } from "../../src/server/requestSecurity";

const accessToken = "header.payload.signature";

test("push routes resolve owner from the backend guest cookie", async (t) => {
  const originalFetch = globalThis.fetch;
  const originalApiBase = process.env.NEXT_PUBLIC_API_BASE_URL;
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://backend.test";
  let observedCookie = "";
  globalThis.fetch = (async (input, init) => {
    assert.equal(String(input), "http://backend.test/api/v1/auth/me");
    observedCookie = new Headers(init?.headers).get("cookie") ?? "";
    return Response.json({ id: "guest-123", isGuest: true });
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalApiBase === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
    else process.env.NEXT_PUBLIC_API_BASE_URL = originalApiBase;
  });

  const request = new NextRequest("http://localhost:3000/api/push/register", {
    method: "POST",
    headers: {
      Origin: "http://localhost:3000",
      Cookie: `access_token=${accessToken}`,
    },
  });
  assert.equal(await requirePushUser(request), "guest-123");
  assert.equal(observedCookie, `access_token=${accessToken}`);
});

test("push routes reject cross-origin guest cookies before contacting the backend", async (t) => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return Response.json({ id: "guest-123", isGuest: true });
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const request = new NextRequest("http://localhost:3000/api/push/register", {
    method: "POST",
    headers: {
      Origin: "https://attacker.example",
      Cookie: `access_token=${accessToken}`,
    },
  });
  assert.equal(await requirePushUser(request), null);
  assert.equal(calls, 0);
});
