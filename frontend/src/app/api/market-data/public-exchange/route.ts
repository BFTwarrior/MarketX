import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ExchangeId = "binance" | "bybit" | "okx" | "bitget";
type EndpointTable = Readonly<Record<string, readonly string[]>>;
interface ExchangeConfig {
  origin: string;
  endpoints: EndpointTable;
}

const EXCHANGES: Readonly<Record<ExchangeId, ExchangeConfig>> = {
  binance: {
    origin: "https://data-api.binance.vision",
    endpoints: {
      "/api/v3/exchangeInfo": [],
      "/api/v3/ticker/24hr": [],
      "/api/v3/klines": ["symbol", "interval", "limit", "startTime", "endTime"],
    },
  },
  bybit: {
    origin: "https://api.bybit.com",
    endpoints: {
      "/v5/market/instruments-info": ["category", "limit"],
      "/v5/market/tickers": ["category"],
      "/v5/market/kline": ["category", "symbol", "interval", "limit", "end"],
    },
  },
  okx: {
    origin: "https://www.okx.com",
    endpoints: {
      "/api/v5/public/instruments": ["instType"],
      "/api/v5/market/tickers": ["instType"],
      "/api/v5/market/candles": ["instId", "bar", "limit", "after"],
      "/api/v5/market/history-candles": ["instId", "bar", "limit", "after"],
    },
  },
  bitget: {
    origin: "https://api.bitget.com",
    endpoints: {
      "/api/v3/market/instruments": ["category"],
      "/api/v3/market/tickers": ["category"],
      "/api/v3/market/candles": ["category", "symbol", "interval", "limit", "endTime"],
      "/api/v3/market/history-candles": ["category", "symbol", "interval", "limit", "endTime"],
    },
  },
};

const SAFE_VALUE = /^[A-Za-z0-9._:-]{1,80}$/;

function compactBinanceExchangeInfo(payload: unknown) {
  const root =
    payload !== null && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : {};
  const rows = Array.isArray(root.symbols) ? root.symbols : [];
  const symbols = rows.flatMap((value) => {
    if (value === null || typeof value !== "object") return [];
    const row = value as Record<string, unknown>;
    const filters = Array.isArray(row.filters)
      ? row.filters.filter(
          (filter) =>
            filter !== null &&
            typeof filter === "object" &&
            (filter as Record<string, unknown>).filterType === "PRICE_FILTER",
        )
      : [];
    return [{
      symbol: row.symbol,
      baseAsset: row.baseAsset,
      quoteAsset: row.quoteAsset,
      status: row.status,
      isSpotTradingAllowed: row.isSpotTradingAllowed,
      filters,
    }];
  });
  return { symbols };
}

function compactBinanceTicker24h(payload: unknown) {
  if (!Array.isArray(payload)) return [];
  const fields = [
    "symbol",
    "lastPrice",
    "priceChange",
    "priceChangePercent",
    "openPrice",
    "highPrice",
    "lowPrice",
    "volume",
    "quoteVolume",
    "bidPrice",
    "askPrice",
    "closeTime",
    "prevClosePrice",
  ];
  return payload.flatMap((value) => {
    if (value === null || typeof value !== "object") return [];
    const row = value as Record<string, unknown>;
    return [Object.fromEntries(fields.map((field) => [field, row[field]]))];
  });
}

function invalidRequest() {
  return NextResponse.json({ error: "Invalid public exchange request." }, { status: 400 });
}

export async function GET(request: NextRequest) {
  const rawProvider = request.nextUrl.searchParams.get("provider");
  const endpoint = request.nextUrl.searchParams.get("path");
  if (
    rawProvider !== "binance" &&
    rawProvider !== "bybit" &&
    rawProvider !== "okx" &&
    rawProvider !== "bitget"
  ) return invalidRequest();
  const provider: ExchangeId = rawProvider;
  if (!endpoint || endpoint.length > 80) return invalidRequest();
  const config = EXCHANGES[provider];
  const allowedParams = config.endpoints[endpoint];
  if (!allowedParams) return invalidRequest();

  const upstreamUrl = new URL(endpoint, config.origin);
  for (const [key, value] of request.nextUrl.searchParams) {
    if (key === "provider" || key === "path") continue;
    if (!allowedParams.includes(key) || !SAFE_VALUE.test(value)) return invalidRequest();
    if (key === "limit") {
      const limit = Number(value);
      if (!Number.isInteger(limit) || limit < 1 || limit > 1000) return invalidRequest();
    }
    upstreamUrl.searchParams.set(key, value);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  const abortUpstream = () => controller.abort(request.signal.reason);
  request.signal.addEventListener("abort", abortUpstream, { once: true });
  if (request.signal.aborted) abortUpstream();
  try {
    const response = await fetch(upstreamUrl, {
      signal: controller.signal,
      cache: "no-store",
      redirect: "error",
      headers: { accept: "application/json" },
    });
    if (provider === "binance" && endpoint === "/api/v3/exchangeInfo" && response.ok) {
      const payload: unknown = await response.json();
      return NextResponse.json(compactBinanceExchangeInfo(payload), {
        headers: { "Cache-Control": "no-store" },
      });
    }
    if (provider === "binance" && endpoint === "/api/v3/ticker/24hr" && response.ok) {
      const payload: unknown = await response.json();
      return NextResponse.json(compactBinanceTicker24h(payload), {
        headers: { "Cache-Control": "no-store" },
      });
    }
    const body = await response.arrayBuffer();
    if (body.byteLength > 16 * 1024 * 1024) {
      return NextResponse.json({ error: "Public exchange response is too large." }, { status: 502 });
    }
    return new NextResponse(body, {
      status: response.status,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": response.headers.get("content-type") ?? "application/json",
      },
    });
  } catch {
    return NextResponse.json({ error: "Public exchange service is unavailable." }, { status: 502 });
  } finally {
    clearTimeout(timeout);
    request.signal.removeEventListener("abort", abortUpstream);
  }
}
