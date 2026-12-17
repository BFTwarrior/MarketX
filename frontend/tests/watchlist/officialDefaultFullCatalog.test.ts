import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import { createStore } from "jotai";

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

const runtimeEnv = process.env as Record<string, string | undefined>;
const originalNodeEnv = runtimeEnv.NODE_ENV;
runtimeEnv.NODE_ENV = "development";
const marketSymbols = require("../../src/services/market-data/symbols") as typeof import("../../src/services/market-data/symbols");
const watchlistStore = require("../../src/store/watchlistStore") as typeof import("../../src/store/watchlistStore");

const BINANCE_ID = "BINANCE:BTCUSDT";
const OFFICIAL_ID = "builtin:official-default";

function installCatalog() {
  marketSymbols.replaceMarketSymbols([
    {
      id: BINANCE_ID,
      name: "Bitcoin / Tether · Binance Spot Preview",
      provider: "binance",
      assetClass: "crypto",
      exchange: "Binance Spot",
      base: "BTC",
      quote: "USDT",
      pricePrecision: 2,
      tickSize: 0.01,
      providerSymbol: "BTCUSDT",
      streamable: true,
    },
    {
      id: "EURUSD",
      name: "Euro / US Dollar",
      provider: "mt5",
      assetClass: "forex",
      exchange: "MT5",
      base: "EUR",
      quote: "USD",
      pricePrecision: 5,
      tickSize: 0.00001,
      providerSymbol: "EURUSD",
      streamable: true,
    },
  ]);
}


const PAIRS: Record<string, string[]> = {
  binance: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "DOGEUSDT", "BNBUSDT"],
  okx: ["BTC-USDT", "ETH-USDT", "SOL-USDT", "XRP-USDT", "DOGE-USDT", "BNB-USDT"],
  bitget: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "DOGEUSDT", "BNBUSDT"],
  gate: ["BTC_USDT", "ETH_USDT", "SOL_USDT", "XRP_USDT", "DOGE_USDT", "BNB_USDT"],
};

function installFullCatalog(): void {
  for (const [provider, tickers] of Object.entries(PAIRS)) {
    for (const ticker of tickers) {
      marketSymbols.mergeMarketSymbols([
        {
          id: provider.toUpperCase() + ":" + ticker,
          name: ticker + " spot",
          provider: provider as "binance",
          assetClass: "crypto",
          exchange: provider,
          base: ticker.split("-")[0],
          quote: "USDT",
          pricePrecision: 2,
          tickSize: 0.01,
          providerSymbol: ticker,
          streamable: true,
        },
      ]);
    }
  }
}

test("a catalog refresh expands the untouched official default to six pairs per exchange", () => {
  installCatalog();
  installFullCatalog();
  const store = createStore();
  store.set(watchlistStore.applyRemoteWatchlistsAtom, []);
  store.set(watchlistStore.refreshPublicSpotWatchlistsAtom);

  const official = store
    .get(watchlistStore.watchlistListsAtom)
    .find((list) => list.id === OFFICIAL_ID);
  assert.ok(official);
  assert.equal(official.symbols.length, 24);
  for (const provider of Object.keys(PAIRS)) {
    const prefix = provider.toUpperCase() + ":";
    assert.equal(
      official.symbols.filter((symbol) => symbol.startsWith(prefix)).length,
      6,
      provider + " keeps six popular pairs",
    );
  }
  // One heading per exchange, anchored at the first pair of its group.
  assert.deepEqual(
    official.sections.map((section) => section.title),
    ["Binance", "OKX", "Bitget", "Gate"],
  );
  assert.deepEqual(
    official.sections.map((section) => section.index),
    [0, 6, 12, 18],
  );
});

test("a user-edited official default is not overwritten by a later catalog refresh", () => {
  installCatalog();
  installFullCatalog();
  const store = createStore();
  store.set(watchlistStore.applyRemoteWatchlistsAtom, []);
  store.set(watchlistStore.addWatchlistSymbolAtom, "EURUSD");
  store.set(watchlistStore.removeWatchlistSymbolAtom, BINANCE_ID);

  store.set(watchlistStore.refreshPublicSpotWatchlistsAtom);

  const official = store
    .get(watchlistStore.watchlistListsAtom)
    .find((list) => list.id === OFFICIAL_ID);
  assert.ok(official);
  // The added pair survives and the removed one stays gone: the refresh must not
  // re-seed the full catalog over the user's edit.
  assert.ok(official.symbols.includes("EURUSD"));
  assert.ok(!official.symbols.includes(BINANCE_ID));
  assert.equal(official.symbols.length, 24);
});

test.after(() => {
  marketSymbols.replaceMarketSymbols([]);
  if (originalNodeEnv === undefined) delete runtimeEnv.NODE_ENV;
  else runtimeEnv.NODE_ENV = originalNodeEnv;
});
