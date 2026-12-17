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

test("an empty backend watchlist shows and selects the official exchange default", () => {
  installCatalog();
  const store = createStore();

  store.set(watchlistStore.applyRemoteWatchlistsAtom, []);

  const lists = store.get(watchlistStore.watchlistListsAtom);
  const official = lists.find((list) => list.id === OFFICIAL_ID);
  assert.ok(official);
  assert.equal(official.name, "官方默认");
  assert.equal(official.builtIn, true);
  // One pair per exchange: the catalog above only knows BTCUSDT for each
  // provider, so the six-per-exchange seed degrades to those four ids.
  assert.deepEqual(official.symbols, [
    "BINANCE:BTCUSDT",
    "OKX:BTC-USDT",
    "BITGET:BTCUSDT",
    "GATE:BTC_USDT",
  ]);
  assert.equal(
    store.get(watchlistStore.activeWatchlistIdAtom),
    OFFICIAL_ID,
  );
  assert.equal(store.get(watchlistStore.activeWatchlistAtom).symbols[0], BINANCE_ID);
});

test("adding the official list preserves user names, symbols, sections, sorting, and active selection", () => {
  installCatalog();
  const store = createStore();
  const userList = {
    id: "server-user-list",
    name: "My list",
    symbols: ["EURUSD"],
    sections: [{ id: "section-1", title: "FX", index: 0 }],
    shared: true,
    sortKey: "price",
    sortDir: "desc",
    position: 0,
    active: true,
  };

  store.set(watchlistStore.applyRemoteWatchlistsAtom, [userList]);

  const lists = store.get(watchlistStore.watchlistListsAtom);
  const preserved = lists.find((list) => list.id === userList.id);
  const official = lists.find((list) => list.id === OFFICIAL_ID);
  assert.ok(preserved);
  assert.equal(preserved.name, "My list");
  assert.deepEqual(preserved.symbols, ["EURUSD"]);
  assert.deepEqual(preserved.sections, userList.sections);
  assert.equal(preserved.shared, true);
  assert.equal(preserved.sortKey, "price");
  assert.equal(preserved.sortDir, "desc");
  assert.ok(official);
  assert.deepEqual(official.symbols, [
    "BINANCE:BTCUSDT",
    "OKX:BTC-USDT",
    "BITGET:BTCUSDT",
    "GATE:BTC_USDT",
  ]);
  assert.equal(store.get(watchlistStore.activeWatchlistIdAtom), userList.id);
});

test("the official default keeps structural actions read-only but accepts symbol add and remove", () => {
  installCatalog();
  const store = createStore();
  store.set(watchlistStore.applyRemoteWatchlistsAtom, []);
  store.set(watchlistStore.setActiveWatchlistAtom, OFFICIAL_ID);

  store.set(watchlistStore.renameWatchlistAtom, "Modified");
  store.set(watchlistStore.addWatchlistSymbolAtom, "EURUSD");
  store.set(watchlistStore.removeWatchlistSymbolAtom, BINANCE_ID);
  store.set(watchlistStore.addWatchlistSectionAtom, "Custom");
  store.set(watchlistStore.clearWatchlistAtom);
  store.set(watchlistStore.removeWatchlistAtom, OFFICIAL_ID);

  const official = store
    .get(watchlistStore.watchlistListsAtom)
    .find((list) => list.id === OFFICIAL_ID);
  assert.ok(official);
  // Rename, sections, clear and delete stay refused; add/remove are allowed.
  assert.equal(official.name, "官方默认");
  assert.deepEqual(official.symbols, [
    "OKX:BTC-USDT",
    "BITGET:BTCUSDT",
    "GATE:BTC_USDT",
    "EURUSD",
  ]);
  // The seeded exchange headings stay (a heading survives losing all its rows,
  // as in any list); the requested custom section is refused.
  assert.deepEqual(
    official.sections.map((section) => section.title),
    ["Binance", "OKX", "Bitget", "Gate"],
  );

  store.set(watchlistStore.copyWatchlistAtom);
  const copy = store.get(watchlistStore.activeWatchlistAtom);
  assert.notEqual(copy.id, OFFICIAL_ID);
  assert.notEqual(copy.builtIn, true);
  assert.deepEqual(copy.symbols, official.symbols);
  store.set(watchlistStore.renameWatchlistAtom, "My Binance list");
  assert.equal(store.get(watchlistStore.activeWatchlistAtom).name, "My Binance list");
});

test.after(() => {
  marketSymbols.replaceMarketSymbols([]);
  if (originalNodeEnv === undefined) delete runtimeEnv.NODE_ENV;
  else runtimeEnv.NODE_ENV = originalNodeEnv;
});
