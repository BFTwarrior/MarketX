import { equal, ok } from "node:assert/strict";
import type { IncomingMessage, ServerResponse } from "node:http";
import { test } from "node:test";
import { NextRequest } from "../support/nextServer.ts";
import { publicExchangeProxy } from "../../vite.publicExchangeProxy.ts";
import viteConfig from "../../vite.config.ts";
import { GET } from "../../src/app/api/market-data/public-exchange/route.ts";

type Middleware = (
  request: IncomingMessage,
  response: ServerResponse,
  next: () => void,
) => void;

function register(
  plugin: ReturnType<typeof publicExchangeProxy>,
  hook: "configureServer" | "configurePreviewServer",
) {
  let middleware: Middleware | undefined;
  const server = { middlewares: { use(value: Middleware) { middleware = value; } } };
  (plugin[hook] as unknown as (value: typeof server) => void)(server);
  ok(middleware);
  return middleware;
}

test("Vite proxy registers one route for development and preview", async (t) => {
  let upstream = "";
  t.mock.method(globalThis, "fetch", async (address: string | URL | Request) => {
    upstream = String(address);
    return Response.json({ data: [] });
  });
  const plugin = publicExchangeProxy();
  equal(plugin.apply, "serve");
  for (const hook of ["configureServer", "configurePreviewServer"] as const) {
    const middleware = register(plugin, hook);
    let status = 200;
    let body = "";
    await new Promise<void>((resolve, reject) => {
      middleware?.(
        { method: "GET", url: "/api/market-data/public-exchange?provider=okx&path=%2Fapi%2Fv5%2Fmarket%2Ftickers&instType=SPOT", on() {} } as unknown as IncomingMessage,
        {
          destroyed: false,
          writableEnded: false,
          headersSent: false,
          setHeader() {},
          on() {},
          end(value: string | Uint8Array = "") { body = value instanceof Uint8Array ? new TextDecoder().decode(value) : value; resolve(); },
          set statusCode(value: number) { status = value; },
        } as unknown as ServerResponse,
        reject,
      );
    });
    equal(status, 200);
    equal(body, JSON.stringify({ data: [] }));
    equal(upstream, "https://www.okx.com/api/v5/market/tickers?instType=SPOT");
  }
});

test("Vite proxy rejects non-GET methods", async () => {
  const middleware = register(publicExchangeProxy(), "configurePreviewServer");
  let status = 0;
  let allow = "";
  let body = "";
  middleware(
    { method: "POST", url: "/api/market-data/public-exchange?provider=gate" } as unknown as IncomingMessage,
    {
      destroyed: false,
      writableEnded: false,
      headersSent: false,
      setHeader(name: string, value: string) { if (name === "Allow") allow = value; },
      end(value = "") { body = String(value); },
      set statusCode(value: number) { status = value; },
    } as unknown as ServerResponse,
    () => { throw new Error("Matched route must not continue."); },
  );
  equal(status, 405);
  equal(allow, "GET");
  ok(body.includes("Method not allowed"));
});

test("Vite preview config installs the public exchange proxy", async () => {
  const loaded = await viteConfig({ command: "serve", mode: "test", isSsrBuild: false, isPreview: true });
  const plugins = loaded.plugins as unknown as Array<{ name?: string }>;
  ok(plugins.some(plugin => plugin?.name === "public-exchange-proxy"));
});

test("Next route keeps GET behavior and rejects unsupported methods through the shared contract", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json([]));
  const response = await GET(new NextRequest(
    "http://localhost/api/market-data/public-exchange?provider=gate&path=%2Fapi%2Fv4%2Fspot%2Ftickers",
  ));
  equal(response.status, 200);
  equal(await response.text(), "[]");

  const rejected = await GET(new NextRequest(
    "http://localhost/api/market-data/public-exchange?provider=gate&path=%2Fapi%2Fv4%2Fspot%2Ftickers",
    { method: "POST" },
  ));
  equal(rejected.status, 405);
});
