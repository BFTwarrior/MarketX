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
type LoadModule = (
  request: string,
  parent: unknown,
  isMain: boolean,
) => unknown;
const moduleLoader = Module as unknown as {
  _load: LoadModule;
  _resolveFilename: ResolveFilename;
};
const originalLoad = moduleLoader._load;
const originalResolveFilename = moduleLoader._resolveFilename;
const resolveFilename = originalResolveFilename.bind(Module);
moduleLoader._resolveFilename = (request, parent, isMain, options) =>
  resolveFilename(
    request.startsWith("@/")
      ? path.resolve(__dirname, "../../src", request.slice(2))
      : request,
    parent,
    isMain,
    options,
  );

type BackendWatchlist =
  import("../../src/services/api/resources/watchlistsApi").BackendWatchlist;
type WatchlistsApi =
  typeof import("../../src/services/api/resources/watchlistsApi");
const marketSymbols = require("../../src/services/market-data/symbols") as typeof import("../../src/services/market-data/symbols");
const realApi = require("../../src/services/api/resources/watchlistsApi") as WatchlistsApi;
const apiMock: WatchlistsApi = { ...realApi };
const originalApi: WatchlistsApi = { ...apiMock };
moduleLoader._load = (request, parent, isMain) =>
  request === "@/services/api/resources/watchlistsApi"
    ? apiMock
    : originalLoad.call(Module, request, parent, isMain);

const authStore = require("../../src/store/authStore") as typeof import("../../src/store/authStore");
const watchlistStore = require("../../src/store/watchlistStore") as typeof import("../../src/store/watchlistStore");
const marketSymbolStore = require("../../src/store/marketSymbolStore") as typeof import("../../src/store/marketSymbolStore");

function remoteList(
  id: string,
  symbols: string[] = [],
  active = false,
): BackendWatchlist {
  return {
    id,
    name: id,
    position: 0,
    symbols,
    sections: [],
    active,
  };
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function nextTurn(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

test.afterEach(() => {
  Object.assign(apiMock, originalApi);
  marketSymbols.replaceMarketSymbols([]);
});

test.after(() => {
  moduleLoader._load = originalLoad;
  moduleLoader._resolveFilename = originalResolveFilename;
});

test("remote loading keeps symbols missing from a partial catalog without writing them back", async () => {
  marketSymbols.replaceMarketSymbols([
    {
      id: "BTCUSD",
      name: "Bitcoin / US Dollar",
      provider: "mt5",
      assetClass: "crypto",
      exchange: "MT5",
      base: "BTC",
      quote: "USD",
      pricePrecision: 2,
      tickSize: 0.01,
      providerSymbol: "BTCUSD",
      streamable: true,
    },
  ]);
  const layoutWrites: string[] = [];
  apiMock.replaceWatchlistLayout = async (id, payload) => {
    layoutWrites.push(id + ":" + payload.symbols.join(","));
    return remoteList(id, payload.symbols);
  };

  const store = createStore();
  store.set(authStore.backendSessionAtom, true);
  store.set(marketSymbolStore.marketSymbolCatalogStatusAtom, "loading");
  store.set(watchlistStore.applyRemoteWatchlistsAtom, [
    remoteList("server-list", ["EURUSD", "XAUUSD"], true),
  ]);
  await nextTurn();

  const loaded = store
    .get(watchlistStore.watchlistListsAtom)
    .find((list) => list.id === "server-list");
  assert.ok(loaded);
  assert.deepEqual(loaded.symbols, ["EURUSD", "XAUUSD"]);
  assert.deepEqual(layoutWrites, []);
});

test("an authoritative catalog still removes invalid symbols and syncs the result", async () => {
  const layoutWrites: string[] = [];
  apiMock.replaceWatchlistLayout = async (id, payload) => {
    layoutWrites.push(id + ":" + payload.symbols.join(","));
    return remoteList(id, payload.symbols);
  };

  const store = createStore();
  store.set(authStore.backendSessionAtom, true);
  store.set(watchlistStore.watchlistListsAtom, [
    {
      id: "server-list",
      name: "server-list",
      symbols: ["EURUSD", "DELISTED"],
      sections: [],
      shared: false,
      sortKey: "symbol",
      sortDir: "asc",
    },
  ]);
  store.set(watchlistStore.activeWatchlistIdAtom, "server-list");
  store.set(watchlistStore.sanitizeWatchlistsForCatalogAtom, ["EURUSD"]);
  await nextTurn();

  const sanitized = store
    .get(watchlistStore.watchlistListsAtom)
    .find((list) => list.id === "server-list");
  assert.ok(sanitized);
  assert.deepEqual(sanitized.symbols, ["EURUSD"]);
  assert.deepEqual(layoutWrites, ["server-list:EURUSD"]);
});

test("remote loading sanitizes and syncs against a ready catalog", async () => {
  marketSymbols.replaceMarketSymbols([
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
  const layoutWrites: string[] = [];
  apiMock.replaceWatchlistLayout = async (id, payload) => {
    layoutWrites.push(id + ":" + payload.symbols.join(","));
    return remoteList(id, payload.symbols);
  };

  const store = createStore();
  store.set(authStore.backendSessionAtom, true);
  store.set(marketSymbolStore.marketSymbolCatalogStatusAtom, "ready");
  store.set(watchlistStore.applyRemoteWatchlistsAtom, [
    remoteList("server-authoritative", ["EURUSD", "DELISTED"], true),
  ]);
  await nextTurn();

  const loaded = store
    .get(watchlistStore.watchlistListsAtom)
    .find((list) => list.id === "server-authoritative");
  assert.ok(loaded);
  assert.deepEqual(loaded.symbols, ["EURUSD"]);
  assert.deepEqual(
    layoutWrites.filter((write) => write.startsWith("server-authoritative:")),
    ["server-authoritative:EURUSD"],
  );
});

test("a late remote create is deleted when its local list was removed", async () => {
  const create = deferred<BackendWatchlist>();
  const deletedIds: string[] = [];
  apiMock.createWatchlist = () => create.promise;
  apiMock.deleteWatchlist = async (id) => {
    deletedIds.push(id);
  };

  const store = createStore();
  store.set(watchlistStore.createWatchlistAtom, "Short-lived");
  const localId = store.get(watchlistStore.activeWatchlistIdAtom);
  store.set(authStore.backendSessionAtom, true);

  const creating = watchlistStore.createRemoteListFromLocal(
    store.get,
    store.set,
    localId,
    "Short-lived",
  );
  store.set(watchlistStore.removeWatchlistAtom, localId);
  create.resolve(remoteList("server-orphan"));

  await creating;

  assert.deepEqual(deletedIds, ["server-orphan"]);
  assert.equal(
    store
      .get(watchlistStore.watchlistListsAtom)
      .some((list) => list.id === "server-orphan"),
    false,
  );
});

test("active watchlist requests wait for earlier responses before sending the next selection", async () => {
  const first = deferred<BackendWatchlist>();
  const second = deferred<BackendWatchlist>();
  const started: string[] = [];
  apiMock.setActiveWatchlist = (id) => {
    started.push(id);
    return id === "server-a" ? first.promise : second.promise;
  };

  const store = createStore();
  store.set(authStore.backendSessionAtom, true);
  store.set(watchlistStore.applyRemoteWatchlistsAtom, [
    remoteList("server-a"),
    remoteList("server-b"),
  ]);

  store.set(watchlistStore.setActiveWatchlistAtom, "server-a");
  await nextTurn();
  store.set(watchlistStore.setActiveWatchlistAtom, "server-b");
  await nextTurn();
  assert.deepEqual(started, ["server-a"]);

  first.resolve(remoteList("server-a"));
  await nextTurn();
  assert.deepEqual(started, ["server-a", "server-b"]);

  second.resolve(remoteList("server-b"));
  await nextTurn();
  assert.deepEqual(started, ["server-a", "server-b"]);
  assert.equal(store.get(watchlistStore.activeWatchlistIdAtom), "server-b");
});
