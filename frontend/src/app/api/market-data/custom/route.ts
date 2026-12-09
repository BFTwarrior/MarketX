import { NextResponse, type NextRequest } from "next/server";
import {
  CUSTOM_DATA_MAX_REQUEST_BYTES,
  CustomDataProxyError,
  isStrictSameOrigin,
  proxyCustomMarketData,
} from "@/server/customDataProxy";
import { parseCustomDataPayload } from "@/services/market-data/customDataProtocol";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function readBoundedJson(req: NextRequest): Promise<unknown> {
  const length = Number(req.headers.get("content-length"));
  if (Number.isFinite(length) && length > CUSTOM_DATA_MAX_REQUEST_BYTES) {
    throw new CustomDataProxyError(400, "Invalid market data request.");
  }
  if (!req.body) throw new CustomDataProxyError(400, "Invalid market data request.");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > CUSTOM_DATA_MAX_REQUEST_BYTES) {
        await reader.cancel();
        throw new CustomDataProxyError(400, "Invalid market data request.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)) as unknown;
  } catch {
    throw new CustomDataProxyError(400, "Invalid market data request.");
  }
}

export async function POST(req: NextRequest) {
  if (!isStrictSameOrigin(req.headers.get("origin"), req.nextUrl.origin)) {
    return NextResponse.json({ error: "Same-origin request required." }, { status: 400 });
  }
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") ?? "")) {
    return NextResponse.json({ error: "JSON request body required." }, { status: 400 });
  }
  try {
    const request = await readBoundedJson(req);
    const upstream = await proxyCustomMarketData(request);
    const payload = parseCustomDataPayload(upstream);
    return NextResponse.json(payload, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof CustomDataProxyError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { error: "Market data source returned an invalid payload." },
      { status: 502 },
    );
  }
}
