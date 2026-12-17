import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import {
  buildPublicExchangeUpstream,
  PUBLIC_EXCHANGE_PROXY_PATH,
  PublicExchangeRequestError,
} from "./src/services/market-data/publicExchangeProxyProtocol.ts";
import {
  PublicExchangeProxyRuntime,
  PublicExchangeUpstreamError,
} from "./src/services/market-data/publicExchangeProxyRuntime.ts";

const runtime = new PublicExchangeProxyRuntime();

function sendJson(response: ServerResponse, status: number, error: string): void {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify({ error }));
}

function sendResult(
  response: ServerResponse,
  result: { status: number; contentType: string; body: Uint8Array },
): void {
  response.statusCode = result.status;
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", result.contentType);
  response.end(result.body);
}

function sendFailure(response: ServerResponse, error: unknown): void {
  if (error instanceof PublicExchangeRequestError) {
    sendJson(response, 400, "Invalid public exchange request.");
    return;
  }
  if (error instanceof PublicExchangeUpstreamError && error.kind === "busy") {
    sendJson(response, 503, "Public exchange service is busy.");
    return;
  }
  if (error instanceof PublicExchangeUpstreamError && error.kind === "too-large") {
    sendJson(response, 502, "Public exchange response is too large.");
    return;
  }
  sendJson(response, 502, "Public exchange service is unavailable.");
}

function registerProxy(server: {
  middlewares: { use(handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void): void };
}): void {
  server.middlewares.use((req, res, next) => {
    let requestUrl: URL;
    try {
      requestUrl = new URL(req.url ?? "", "http://127.0.0.1");
    } catch {
      return next();
    }
    if (requestUrl.pathname !== PUBLIC_EXCHANGE_PROXY_PATH) return next();
    if (req.method?.toUpperCase() !== "GET") {
      res.setHeader("Allow", "GET");
      sendJson(res, 405, "Method not allowed.");
      return;
    }

    let plan;
    try {
      plan = buildPublicExchangeUpstream(requestUrl, req.method);
    } catch (error) {
      sendFailure(res, error);
      return;
    }

    const controller = new AbortController();
    req.on("aborted", () => controller.abort());
    res.on("close", () => {
      if (!res.writableEnded) controller.abort();
    });

    void runtime.execute(plan, controller.signal)
      .then(result => {
        if (!res.destroyed) sendResult(res, result);
      })
      .catch(error => {
        if (!res.destroyed && !res.headersSent) sendFailure(res, error);
        else if (!res.destroyed) res.destroy(error instanceof Error ? error : undefined);
      });
  });
}

/** Same-origin adapter for Vite's dev server and static preview server. */
export function publicExchangeProxy(): Plugin {
  return {
    name: "public-exchange-proxy",
    apply: "serve",
    configureServer: registerProxy,
    configurePreviewServer: registerProxy,
  };
}
