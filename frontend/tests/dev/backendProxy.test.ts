import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type RequestListener } from "node:http";
import { test, type TestContext } from "node:test";

async function listen(t: TestContext, handler: RequestListener) {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return `http://127.0.0.1:${address.port}`;
}

test("an explicitly provided development proxy forwards the catalog to its upstream", async (t) => {
  const path = "/api/v1/indicator-runtime/catalog";
  const requests: string[] = [];
  const upstream = await listen(t, (request, response) => {
    requests.push(`${request.method} ${request.url}`);
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ indicators: [], errors: [] }));
  });
  const proxy = await listen(t, async (request, response) => {
    if (request.method !== "GET" || request.url !== path) {
      response.writeHead(404).end();
      return;
    }
    try {
      const result = await fetch(upstream + path);
      response.writeHead(result.status, { "content-type": "application/json" });
      response.end(await result.text());
    } catch {
      response.writeHead(502).end();
    }
  });

  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalEnv = process.env;
  t.after(() => {
    process.env = originalEnv;
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location: new URL(proxy) },
  });
  process.env = {
    ...originalEnv,
    NODE_ENV: "development",
    NEXT_PUBLIC_DEV_API_PROXY: "true",
    NEXT_PUBLIC_API_BASE_URL: "",
  };
  const { listIndicatorRuntimeCatalog } = await import("../../src/services/api/resources/indicatorRuntimeApi");
  assert.deepEqual(await listIndicatorRuntimeCatalog(), []);
  assert.deepEqual(requests, [`GET ${path}`]);
});
