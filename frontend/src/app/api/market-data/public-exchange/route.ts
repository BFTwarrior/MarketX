import {
  buildPublicExchangeUpstream,
  PublicExchangeRequestError,
} from "../../../../services/market-data/publicExchangeProxyProtocol.ts";
import {
  PublicExchangeProxyRuntime,
  PublicExchangeUpstreamError,
} from "../../../../services/market-data/publicExchangeProxyRuntime.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const proxyRuntime = new PublicExchangeProxyRuntime();

function responseBody(bytes: Uint8Array): ArrayBuffer | null {
  if (bytes.byteLength === 0) return null;
  const body = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(body).set(bytes);
  return body;
}

function jsonError(status: number, message: string): Response {
  return Response.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/** Legacy route adapter; protocol and upstream limits are shared with Vite. */
export async function GET(request: Request): Promise<Response> {
  let plan;
  try {
    plan = buildPublicExchangeUpstream(new URL(request.url), request.method);
  } catch (error) {
    if (error instanceof PublicExchangeRequestError && request.method !== "GET") {
      return jsonError(405, "Method not allowed.");
    }
    return jsonError(400, "Invalid public exchange request.");
  }

  try {
    const result = await proxyRuntime.execute(plan, request.signal);
    return new Response(responseBody(result.body), {
      status: result.status,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": result.contentType,
      },
    });
  } catch (error) {
    if (error instanceof PublicExchangeUpstreamError && error.kind === "busy") {
      return jsonError(503, "Public exchange service is busy.");
    }
    if (error instanceof PublicExchangeUpstreamError && error.kind === "too-large") {
      return jsonError(502, "Public exchange response is too large.");
    }
    return jsonError(502, "Public exchange service is unavailable.");
  }
}
