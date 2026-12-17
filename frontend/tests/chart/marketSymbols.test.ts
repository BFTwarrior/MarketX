import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import { createStore } from "jotai";
import {
  BINANCE_BTCUSDT_PREVIEW,
  createInitialMarketSymbols,
  getAllMarketSymbols,
  getMarketSymbol,
  retainDevelopmentBtcusdtPreview,
  replaceMarketSymbols,
  twelveDataSymbol,
  twelveDataSymbolMap,
} from "../../src/services/market-data/symbols";
import type { MarketSymbol } from "../../src/types";

type ResolveFilename = (
  request: string,
  parent: unknown,
  isMain: boolean,
  options?: unknown,
) => string;
const moduleLoader = Module as unknown as {
  _resolveFilename: ResolveFilename;
};
const originalResolveFilename = moduleLoader._resolveFilename.bind(Module);
moduleLoader._resolveFilename = (request, parent, isMain, options) =>
  originalResolveFilename(
    request.startsWith("@/")
      ? path.resolve(__dirname, "../../src", request.slice(2))
      : request,
    parent,
    isMain,
    options,
  );
// tsx exposes imports through read-only getters. Install an isolated, writable
// copy before the store captures its module reference in this test process.
const apiPath = require.resolve("../../src/services/api/resources/mt5Api");
const mt5Api = { ...require(apiPath) } as typeof import("../../src/services/api/resources/mt5Api");
require.cache[apiPath]!.exports = mt5Api;
const marketSymbolStore = require("../../src/store/marketSymbolStore") as typeof import("../../src/store/marketSymbolStore");
const chartStore = require("../../src/store/chartStore") as typeof import("../../src/store/chartStore");
const { BinanceProvider } = require("../../src/services/market-data/providers/BinanceProvider") as typeof import("../../src/services/market-data/providers/BinanceProvider");
const runtimeEnv = process.env as Record<string, string | undefined>;

function restoreNodeEnv(value: string | undefined) {
  if (value === undefined) delete runtimeEnv.NODE_ENV;
  else runtimeEnv.NODE_ENV = value;
}

function symbol(id: string, providerSymbol = id): MarketSymbol {
  return {
    id,
    name: id,
    provider: "mt5",
    assetClass: "forex",
    exchange: "MT5",
    base: id.slice(0, 3),
    quote: id.slice(3, 6),
    pricePrecision: 5,
    tickSize: 0.00001,
    providerSymbol,
    streamable: true,
  };
}

test("MT5-first compatibility helper returns the raw symbol before catalog hydration", () => {
  replaceMarketSymbols([]);

  assert.equal(twelveDataSymbol("EURUSD"), "EURUSD");
  assert.equal(twelveDataSymbol("XAUUSD"), "XAUUSD");
  assert.deepEqual(twelveDataSymbolMap(), {
    "BINANCE:BTCUSDT": "BTCUSDT",
    "BYBIT:BTCUSDT": "BTCUSDT",
    "OKX:BTC-USDT": "BTC-USDT",
    "GATE:BTC_USDT": "BTC_USDT",
    "BITGET:BTCUSDT": "BTCUSDT",
  });
});

test("MT5-first compatibility helper uses backend catalog provider symbols", () => {
  replaceMarketSymbols([
    symbol("EURUSD", "EURUSD.raw"),
    symbol("XAUUSD", "XAUUSD.raw"),
  ]);

  assert.equal(twelveDataSymbol("EURUSD"), "EURUSD.raw");
  assert.equal(twelveDataSymbol("XAUUSD"), "XAUUSD.raw");
  assert.equal(twelveDataSymbolMap().EURUSD, "EURUSD.raw");
  assert.equal(twelveDataSymbolMap().XAUUSD, "XAUUSD.raw");

  replaceMarketSymbols([]);
});

test("public exchange previews are available before instrument catalogs load", () => {
  assert.equal(BINANCE_BTCUSDT_PREVIEW.id, "BINANCE:BTCUSDT");
  assert.equal(BINANCE_BTCUSDT_PREVIEW.provider, "binance");
  assert.equal(BINANCE_BTCUSDT_PREVIEW.exchange, "Binance Spot");
  assert.equal(BINANCE_BTCUSDT_PREVIEW.base, "BTC");
  assert.equal(BINANCE_BTCUSDT_PREVIEW.quote, "USDT");
  assert.equal(BINANCE_BTCUSDT_PREVIEW.providerSymbol, "BTCUSDT");
  assert.equal(BINANCE_BTCUSDT_PREVIEW.tickSize, 0.01);
  const expectedPreviewIds = ["BINANCE:BTCUSDT", "BYBIT:BTCUSDT", "OKX:BTC-USDT", "BITGET:BTCUSDT", "GATE:BTC_USDT"];
  assert.deepEqual(createInitialMarketSymbols(true).map(({ id }) => id), expectedPreviewIds);
  assert.deepEqual(createInitialMarketSymbols(false).map(({ id }) => id), expectedPreviewIds);
});

test("development catalog failure retains Binance data and only selects it for an empty chart", async () => {
  const originalNodeEnv = runtimeEnv.NODE_ENV;
  const originalGetMt5Symbols = mt5Api.getMt5Symbols;
  runtimeEnv.NODE_ENV = "development";
  mt5Api.getMt5Symbols = async () => {
    throw new Error("catalog unavailable");
  };
  replaceMarketSymbols([]);
  const store = createStore();

  try {
    await store.set(marketSymbolStore.refreshMt5SymbolCatalogAtom);
    assert.equal(getMarketSymbol("BINANCE:BTCUSDT")?.provider, "binance");
    assert.equal(store.get(chartStore.symbolAtom), "BINANCE:BTCUSDT");

    store.set(chartStore.setSymbolAtom, "ETHUSD");
    await store.set(marketSymbolStore.refreshMt5SymbolCatalogAtom);
    assert.equal(store.get(chartStore.symbolAtom), "ETHUSD");
  } finally {
    mt5Api.getMt5Symbols = originalGetMt5Symbols;
    restoreNodeEnv(originalNodeEnv);
    replaceMarketSymbols([]);
  }
});

test("a non-empty MT5 catalog retains the namespaced Binance preview without colliding with broker BTCUSDT", async () => {
  const originalNodeEnv = runtimeEnv.NODE_ENV;
  const originalGetMt5Symbols = mt5Api.getMt5Symbols;
  runtimeEnv.NODE_ENV = "development";
  mt5Api.getMt5Symbols = async () => ({
    connected: true,
    bridgeUrl: "http://localhost",
    source: "test",
    count: 2,
    streamSymbols: ["EURUSD", "BTCUSDT"],
    symbols: [
      {
        name: "EURUSD",
        description: "Euro vs US Dollar",
        visible: true,
        digits: 5,
        point: 0.00001,
        spread: 10,
        trade_mode: 4,
        currency_base: "EUR",
        currency_profit: "USD",
      },
      {
        name: "BTCUSDT",
        description: "Broker Bitcoin",
        visible: true,
        digits: 2,
        point: 0.01,
        spread: 10,
        trade_mode: 4,
        currency_base: "BTC",
        currency_profit: "USDT",
      },
    ],
  });
  replaceMarketSymbols([]);
  const store = createStore();

  try {
    await store.set(marketSymbolStore.refreshMt5SymbolCatalogAtom);
    assert.equal(getMarketSymbol("BINANCE:BTCUSDT")?.provider, "binance");
    assert.equal(store.get(marketSymbolStore.marketSymbolCatalogStatusAtom), "ready");
    assert.equal(getMarketSymbol("BTCUSDT")?.provider, "mt5");
    assert.deepEqual(
      getAllMarketSymbols().map(({ id }) => id).sort(),
      ["BINANCE:BTCUSDT", "BITGET:BTCUSDT", "BTCUSDT", "BYBIT:BTCUSDT", "EURUSD", "GATE:BTC_USDT", "OKX:BTC-USDT"],
    );
  } finally {
    mt5Api.getMt5Symbols = originalGetMt5Symbols;
    restoreNodeEnv(originalNodeEnv);
    replaceMarketSymbols([]);
  }
});

test("empty catalog refresh retains the built-in public exchange previews", async () => {
  const originalNodeEnv = runtimeEnv.NODE_ENV;
  const originalGetMt5Symbols = mt5Api.getMt5Symbols;
  runtimeEnv.NODE_ENV = "development";
  mt5Api.getMt5Symbols = async () => ({
    connected: false,
    bridgeUrl: "",
    source: "test",
    count: 0,
    streamSymbols: [],
    symbols: [],
  });
  replaceMarketSymbols([]);
  const store = createStore();

  try {
    await store.set(marketSymbolStore.refreshMt5SymbolCatalogAtom);
    assert.equal(getMarketSymbol("BINANCE:BTCUSDT")?.provider, "binance");
    assert.equal(store.get(chartStore.symbolAtom), "BINANCE:BTCUSDT");

    runtimeEnv.NODE_ENV = "production";
    replaceMarketSymbols([]);
    assert.equal(retainDevelopmentBtcusdtPreview(), false);
    assert.equal(getMarketSymbol("BINANCE:BTCUSDT")?.provider, "binance");
    assert.deepEqual(
      getAllMarketSymbols().map(({ id }) => id).sort(),
      ["BINANCE:BTCUSDT", "BITGET:BTCUSDT", "BYBIT:BTCUSDT", "GATE:BTC_USDT", "OKX:BTC-USDT"],
    );
  } finally {
    mt5Api.getMt5Symbols = originalGetMt5Symbols;
    restoreNodeEnv(originalNodeEnv);
    replaceMarketSymbols([]);
  }
});

test("Binance provider maps canonical preview IDs to the native BTCUSDT stream", () => {
  replaceMarketSymbols([{ ...BINANCE_BTCUSDT_PREVIEW }]);
  const events: import("../../src/types").MarketDataEvent[] = [];
  const provider = new BinanceProvider({ onEvent: event => events.push(event) });
  const internals = provider as unknown as {
    streams: Set<string>;
    streamsFor: (sub: {
      symbol: string;
      channels: ("ticker" | "kline")[];
      timeframe?: "15m";
    }) => string[];
    handleMessage: (raw: string) => void;
    normalizeKline: (message: Record<string, unknown>) => {
      candle: { time: number };
      symbol: string;
    };
    unsubscribe: (symbol: string) => void;
  };

  try {
    assert.deepEqual(
      internals.streamsFor({
        symbol: "BINANCE:BTCUSDT",
        channels: ["ticker", "kline"],
        timeframe: "15m",
      }),
      ["btcusdt@ticker", "btcusdt@kline_15m"],
    );
    internals.handleMessage(JSON.stringify({
      e: "24hrTicker",
      s: "BTCUSDT",
      c: "83000",
      p: "100",
      P: "0.12",
      o: "82900",
      h: "83100",
      l: "82800",
      v: "12",
      E: 1_760_000_000_000,
    }));
    const event = events.at(-1);
    assert.ok(event?.type === "quote");
    assert.equal(event.quote.last, 83000);
    assert.equal(event.symbol, "BINANCE:BTCUSDT");
    assert.equal(event.quote.symbol, "BINANCE:BTCUSDT");
    const candleEvent = internals.normalizeKline({
      k: {
        s: "BTCUSDT",
        t: 1_760_000_000_000,
        o: "83000",
        h: "83100",
        l: "82900",
        c: "83050",
        v: "1",
        x: false,
        i: "15m",
      },
    });
    assert.equal(candleEvent.symbol, "BINANCE:BTCUSDT");
    assert.equal(candleEvent.candle.time, 1_760_000_000);

    internals.streams.add("btcusdt@ticker");
    internals.unsubscribe("BINANCE:BTCUSDT");
    assert.equal(internals.streams.size, 0);
  } finally {
    replaceMarketSymbols([]);
  }
});
