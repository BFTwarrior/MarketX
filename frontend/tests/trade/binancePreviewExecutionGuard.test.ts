import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import { createStore } from "jotai";
import type { ExecutionAccountSummary } from "../../src/types/execution";
import type { Mt5OrderRequest, Mt5SymbolInfo } from "../../src/types/mt5";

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
const marketSymbols = require("../../src/services/market-data/symbols") as typeof import("../../src/services/market-data/symbols");
const executionRegistryStore = require("../../src/store/executionRegistryStore") as typeof import("../../src/store/executionRegistryStore");
const mt5Store = require("../../src/store/mt5Store") as typeof import("../../src/store/mt5Store");
const executionRuntime = require("../../src/services/execution/runtime") as typeof import("../../src/services/execution/runtime");

const account: ExecutionAccountSummary = {
  id: "mt5-account",
  label: "Test broker",
  venueKind: "metatrader5",
  brokerCode: "test-broker",
  externalAccountRef: "123",
  mode: "demo",
  status: "ready",
  currency: "USD",
  tradeAllowed: true,
};

const symbolInfo: Mt5SymbolInfo = {
  chartSymbol: "BINANCE:BTCUSDT",
  brokerSymbol: "BTCUSDT",
  digits: 2,
  point: 0.01,
  lotStep: 0.01,
  minLot: 0.01,
  maxLot: 10,
  tradeMode: "full",
  updatedAt: Date.now(),
};

const order: Mt5OrderRequest = {
  clientOrderId: "test-binance-order",
  chartSymbol: "BINANCE:BTCUSDT",
  brokerSymbol: "BTCUSDT",
  side: "buy",
  type: "market",
  volume: 0.01,
};

function preparedStore() {
  const store = createStore();
  store.set(executionRegistryStore.executionAccountsAtom, [account]);
  store.set(executionRegistryStore.selectedExecutionAccountIdAtom, account.id);
  store.set(mt5Store.executionModeAtom, "mt5");
  store.set(mt5Store.mt5StatusAtom, "connected");
  store.set(mt5Store.mt5AccountAtom, {
    accountId: "123",
    broker: "Test broker",
    server: "Test server",
    mode: "demo",
    currency: "USD",
    balance: 10_000,
    equity: 10_000,
    margin: 0,
    freeMargin: 10_000,
    leverage: 100,
    tradeAllowed: true,
    updatedAt: Date.now(),
  });
  store.set(mt5Store.mt5SymbolInfoAtom, { [symbolInfo.chartSymbol]: symbolInfo });
  return store;
}

test("Binance BTC preview is blocked from MT5 even when same-name broker metadata exists", () => {
  marketSymbols.replaceMarketSymbols([
    {
      id: "BINANCE:BTCUSDT",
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
  ]);
  let sent = 0;
  executionRuntime.setExecutionRuntimeHandlers({
    send: () => {
      sent += 1;
      return "unexpected-request";
    },
    connect: () => undefined,
    disconnect: () => undefined,
  });

  try {
    assert.equal(preparedStore().set(mt5Store.placeMt5OrderAtom, order), false);
    assert.equal(sent, 0);
  } finally {
    executionRuntime.setExecutionRuntimeHandlers(null);
    marketSymbols.replaceMarketSymbols([]);
  }
});

test("normal MT5 symbols still pass the original order validation", () => {
  marketSymbols.replaceMarketSymbols([
    {
      id: "BTCUSDT",
      name: "Broker Bitcoin",
      provider: "mt5",
      assetClass: "crypto",
      exchange: "MT5",
      base: "BTC",
      quote: "USDT",
      pricePrecision: 2,
      tickSize: 0.01,
      providerSymbol: "BTCUSDT",
      streamable: true,
    },
  ]);
  let sent = 0;
  executionRuntime.setExecutionRuntimeHandlers({
    send: () => {
      sent += 1;
      return "request-1";
    },
    connect: () => undefined,
    disconnect: () => undefined,
  });

  try {
    const mt5SymbolInfo = { ...symbolInfo, chartSymbol: "BTCUSDT" };
    const store = preparedStore();
    store.set(mt5Store.mt5SymbolInfoAtom, { BTCUSDT: mt5SymbolInfo });
    const mt5Order = { ...order, chartSymbol: "BTCUSDT" };
    assert.equal(store.set(mt5Store.placeMt5OrderAtom, mt5Order), true);
    assert.equal(sent, 1);
  } finally {
    executionRuntime.setExecutionRuntimeHandlers(null);
    marketSymbols.replaceMarketSymbols([]);
  }
});
