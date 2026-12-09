import assert from "node:assert/strict";
import test from "node:test";
import {
  resolvePricePrecision,
  tickSizeDecimals,
} from "../../src/utils/pricePrecision";
import {
  clearBinanceTickSizeCache,
  fetchBinanceSpotTickSize,
} from "../../src/services/market-data/binanceExchangeInfo";
import {
  binanceProviderSymbolFromSymbolId,
  ensureSymbolTickSize,
  hydrateBinanceSpotMetadata,
} from "../../src/services/market-data/binanceSymbolMetadata";
import {
  formatMarketPrice,
  formatPriceBySymbol,
} from "../../src/services/market-data/priceFormatting";
import {
  getMarketSymbol,
  registerBinanceSpotSymbol,
  replaceMarketSymbols,
} from "../../src/services/market-data/symbols";

type FetchCall = { url: string };
type StubFetch = typeof fetch & { calls: FetchCall[] };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function exchangeInfoBody(tickSize: string, symbol = "DOGEUSDT") {
  return {
    timezone: "UTC",
    serverTime: 1,
    symbols: [
      {
        symbol,
        filters: [
          {
            filterType: "PRICE_FILTER",
            minPrice: tickSize,
            maxPrice: "1000.00000000",
            tickSize,
          },
        ],
      },
    ],
  };
}

/** Echo the requested symbol (as the real endpoint does) with the given tick. */
function exchangeInfoFor(tickBySymbol: Record<string, string>) {
  return (url: string) => {
    const symbol = new URL(url).searchParams.get("symbol") ?? "";
    const tickSize = tickBySymbol[symbol.toUpperCase()] ?? tickBySymbol["*"];
    return jsonResponse(exchangeInfoBody(tickSize, symbol));
  };
}

/** A fetch stub that records every URL and replies with the given factory. */
function stubFetch(
  factory: (url: string) => Response | Promise<Response>,
): StubFetch {
  const calls: FetchCall[] = [];
  const impl = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push({ url });
    return factory(url);
  }) as StubFetch;
  impl.calls = calls;
  return impl;
}

function resetRegistry() {
  replaceMarketSymbols([]);
  clearBinanceTickSizeCache();
}

test("tickSizeDecimals derives display decimals from PRICE_FILTER tick size", () => {
  assert.equal(tickSizeDecimals("0.01000000"), 2);
  assert.equal(tickSizeDecimals("0.10000000"), 1);
  assert.equal(tickSizeDecimals("0.00001000"), 5);
  assert.equal(tickSizeDecimals("0.00010000"), 4);
  assert.equal(tickSizeDecimals("1.00000000"), 0);
  assert.equal(tickSizeDecimals("10.00000000"), 0);
  assert.equal(tickSizeDecimals("1000.00000000"), 0);
  assert.equal(tickSizeDecimals(0.01), 2);
  assert.equal(tickSizeDecimals(0.1), 1);
  assert.equal(tickSizeDecimals(1e-8), 8);
  assert.equal(tickSizeDecimals(0.25), 2);
  assert.equal(tickSizeDecimals("1e-8"), 8);
  assert.equal(tickSizeDecimals(null), null);
  assert.equal(tickSizeDecimals(undefined), null);
  assert.equal(tickSizeDecimals(0), null);
  assert.equal(tickSizeDecimals(-1), null);
  assert.equal(tickSizeDecimals("abc"), null);
  assert.equal(tickSizeDecimals(""), null);
});

test("resolvePricePrecision prefers the tick, then metadata precision, then fallback", () => {
  assert.equal(resolvePricePrecision(2, 0.00001, 2), 5);
  assert.equal(resolvePricePrecision(undefined, 0.0001, 2), 4);
  assert.equal(resolvePricePrecision(undefined, 0.1, 2), 1);
  assert.equal(resolvePricePrecision(4, null, 2), 4);
  assert.equal(resolvePricePrecision(undefined, undefined, 2), 2);
  assert.equal(resolvePricePrecision(null, null, 5), 5);
  assert.equal(resolvePricePrecision(2, 0, 2), 2);
  assert.equal(resolvePricePrecision(Number.NaN, Number.NaN, 2), 2);
});

test("fetchBinanceSpotTickSize reads PRICE_FILTER.tickSize for one symbol and caches it", async () => {
  resetRegistry();
  const fetchImpl = stubFetch(() => jsonResponse(exchangeInfoBody("0.00001000")));
  const first = await fetchBinanceSpotTickSize("DOGEUSDT", { fetchImpl });
  const second = await fetchBinanceSpotTickSize("DOGEUSDT", { fetchImpl });

  assert.deepEqual(first, { tickSize: 0.00001, decimals: 5 });
  assert.deepEqual(second, { tickSize: 0.00001, decimals: 5 });
  assert.equal(fetchImpl.calls.length, 1);
  assert.equal(
    fetchImpl.calls[0].url,
    "https://data-api.binance.vision/api/v3/exchangeInfo?symbol=DOGEUSDT",
  );
});

test("fetchBinanceSpotTickSize returns null instead of throwing on failures", async () => {
  const cases: Array<(url: string) => Response | Promise<Response>> = [
    () => jsonResponse({}, 500),
    () => jsonResponse({ symbols: [] }),
    () =>
      jsonResponse({
        symbols: [{ symbol: "DOGEUSDT", filters: [{ filterType: "LOT_SIZE", stepSize: "1" }] }],
      }),
    () => Promise.reject(new Error("network down")),
  ];
  for (const factory of cases) {
    clearBinanceTickSizeCache();
    const fetchImpl = stubFetch(factory);
    const result = await fetchBinanceSpotTickSize("DOGEUSDT", { fetchImpl });
    assert.equal(result, null);
  }
});

test("ensureSymbolTickSize registers an off-catalog Binance spot symbol with the real tick", async () => {
  resetRegistry();
  const fetchImpl = stubFetch(() => jsonResponse(exchangeInfoBody("0.00001000")));
  const info = await ensureSymbolTickSize("BINANCE:DOGEUSDT", { fetchImpl });

  assert.deepEqual(info, { tickSize: 0.00001, decimals: 5 });
  const meta = getMarketSymbol("BINANCE:DOGEUSDT");
  assert.ok(meta, "symbol must be registered");
  assert.equal(meta?.provider, "binance");
  assert.equal(meta?.providerSymbol, "DOGEUSDT");
  assert.equal(meta?.tickSize, 0.00001);
  assert.equal(meta?.pricePrecision, 5);
});

test("ensureSymbolTickSize keeps the 2-decimal fallback when exchangeInfo is unavailable", async () => {
  resetRegistry();
  const fetchImpl = stubFetch(() => Promise.reject(new Error("offline")));
  const info = await ensureSymbolTickSize("BINANCE:XRPUSDT", { fetchImpl });

  assert.equal(info, null);
  const meta = getMarketSymbol("BINANCE:XRPUSDT");
  assert.ok(meta, "symbol must still be registered");
  assert.equal(meta?.pricePrecision, 2);
  assert.equal(meta?.tickSize, 0.01);
});

test("ensureSymbolTickSize never calls Binance for non-Binance symbols", async () => {
  resetRegistry();
  registerBinanceSpotSymbol("BTCUSDT");
  const fetchImpl = stubFetch(() => jsonResponse(exchangeInfoBody("0.01000000")));
  assert.equal(await ensureSymbolTickSize("EURUSD", { fetchImpl }), null);
  assert.equal(fetchImpl.calls.length, 0);
  assert.equal(binanceProviderSymbolFromSymbolId("EURUSD"), null);
  assert.equal(binanceProviderSymbolFromSymbolId("BINANCE:DOGEUSDT"), "DOGEUSDT");
  assert.equal(
    binanceProviderSymbolFromSymbolId("binance:dogeusdt"),
    "DOGEUSDT",
  );
});

test("hydrateBinanceSpotMetadata backfills every registered Binance spot symbol", async () => {
  resetRegistry();
  registerBinanceSpotSymbol("BTCUSDT");
  registerBinanceSpotSymbol("XRPUSDT");
  const fetchImpl = stubFetch(
    exchangeInfoFor({ BTCUSDT: "0.01000000", XRPUSDT: "0.00010000" }),
  );
  await hydrateBinanceSpotMetadata(undefined, { fetchImpl });

  assert.equal(getMarketSymbol("BINANCE:BTCUSDT")?.pricePrecision, 2);
  assert.equal(getMarketSymbol("BINANCE:XRPUSDT")?.pricePrecision, 4);
});

test("formatPriceBySymbol prints the real spot precision with thousands grouping", async () => {
  resetRegistry();
  const fetchImpl = stubFetch(
    exchangeInfoFor({
      DOGEUSDT: "0.00001000",
      XRPUSDT: "0.00010000",
      BTCUSDT: "0.01000000",
    }),
  );
  await ensureSymbolTickSize("BINANCE:DOGEUSDT", { fetchImpl });
  await ensureSymbolTickSize("BINANCE:XRPUSDT", { fetchImpl });
  await ensureSymbolTickSize("BINANCE:BTCUSDT", { fetchImpl });

  assert.equal(formatPriceBySymbol("BINANCE:DOGEUSDT", 0.16325), "0.16325");
  assert.equal(formatPriceBySymbol("BINANCE:XRPUSDT", 0.5234), "0.5234");
  assert.equal(formatPriceBySymbol("BINANCE:BTCUSDT", 80216.6), "80,216.60");
  assert.equal(formatPriceBySymbol("BINANCE:NEWUSDT", 0.16325), "0.16");
  assert.equal(formatPriceBySymbol("BINANCE:DOGEUSDT", Number.NaN), "—");
});

test("formatMarketPrice uses market tick metadata for drawing price labels", () => {
  assert.equal(
    formatMarketPrice(0.16325, { pricePrecision: 2, tickSize: 0.00001 }),
    "0.16325",
  );
  assert.equal(
    formatMarketPrice(0.16325, { pricePrecision: 2, tickSize: 0.0001 }),
    "0.1633",
  );
  assert.equal(formatMarketPrice(80216.6, { pricePrecision: 2 }), "80,216.60");
  assert.equal(formatMarketPrice(0.16325, undefined), "0.16");
  assert.equal(formatMarketPrice(0.16325, { pricePrecision: 5 }), "0.16325");
});
