import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import test from "node:test";

type ResolveFilename = (
  request: string,
  parent: unknown,
  isMain: boolean,
  options?: unknown,
) => string;

const moduleLoader = Module as unknown as { _resolveFilename: ResolveFilename };
const originalResolveFilename = moduleLoader._resolveFilename.bind(Module);
moduleLoader._resolveFilename = (request, parent, isMain, options) =>
  originalResolveFilename(
    request.startsWith("@/") ? path.resolve(__dirname, "../../src", request.slice(2)) : request,
    parent,
    isMain,
    options,
  );

import type { Mt5Candle, Mt5HistorySnapshot } from "../../src/services/api/resources/mt5Api";

type Mt5HistoryParams = {
  symbol: string;
  timeframe: string;
  limit?: number;
  before?: number;
  refresh?: boolean;
};

const start = Date.UTC(2026, 0, 1) / 1000;
const requested: Mt5HistoryParams[] = [];

function snapshotFor(params: Mt5HistoryParams): Mt5HistorySnapshot {
  const limit = params.limit ?? 1;
  const candles: Mt5Candle[] = Array.from({ length: limit }, (_, index) => {
    const time = start + index * 60;
    return {
      time,
      open: 1 + index / 10_000,
      high: 1.001 + index / 10_000,
      low: 0.999 + index / 10_000,
      close: 1.0005 + index / 10_000,
      volume: 10,
    };
  });
  const lastBarTime = candles[candles.length - 1]!.time;
  return {
    connected: true,
    bridgeUrl: "ws://test",
    source: "mt5",
    symbol: "EURUSD",
    timeframe: "1m",
    candles,
    hasMore: false,
    stale: false,
    refreshPending: false,
    freshnessKnown: true,
    lastBarTime,
    minimumFreshBarTime: lastBarTime,
  };
}

// Replace only the MT5 transport module before HistoricalDataService captures
// its imports. Everything else (symbols, aggregation, freshness checks) runs
// against the production implementation.
const mt5ApiPath = require.resolve("../../src/services/api/resources/mt5Api");
require.cache[mt5ApiPath] = {
  id: mt5ApiPath,
  filename: mt5ApiPath,
  loaded: true,
  exports: {
    getMt5History: async (params: Mt5HistoryParams) => {
      requested.push(params);
      return snapshotFor(params);
    },
    getMt5HistoryAround: async () => {
      throw new Error("getMt5HistoryAround is not used by this test");
    },
  },
} as unknown as NodeModule;

const { HistoricalDataService } = require("../../src/services/market-data/HistoricalDataService") as typeof import("../../src/services/market-data/HistoricalDataService");
const { canPublishMt5HistoryPage } = require("../../src/services/market-data/mt5HistoryFreshness") as typeof import("../../src/services/market-data/mt5HistoryFreshness");
const { replaceMarketSymbols } = require("../../src/services/market-data/symbols") as typeof import("../../src/services/market-data/symbols");

replaceMarketSymbols([{
  id: "EURUSD",
  name: "EUR / USD",
  provider: "mt5",
  assetClass: "forex",
  exchange: "MT5",
  base: "EUR",
  quote: "USD",
  pricePrecision: 5,
  tickSize: 0.00001,
  providerSymbol: "EURUSD",
  streamable: true,
}]);

test("MT5 7m aggregation forwards authoritative freshness metadata", async () => {
  requested.length = 0;
  const page = await new HistoricalDataService().loadHistoryPage({
    symbol: "EURUSD",
    timeframe: "7m",
    limit: 10,
  });

  assert.equal(requested.length, 1);
  assert.equal(requested[0]?.timeframe, "1m");
  assert.equal(requested[0]?.limit, 76);
  assert.equal(page.candles.length, 10);
  assert.equal(page.authoritative, true);
  assert.equal(page.freshnessKnown, true);
  assert.equal(page.refreshPending, false);
  assert.equal(page.stale, false);
  assert.equal(canPublishMt5HistoryPage(page), true);

  const aggregatedLastBarTime = page.candles[page.candles.length - 1]!.time;
  assert.equal(page.lastBarTime, aggregatedLastBarTime);
  // The 1m base page ended at 75 minutes; the last complete 7m bucket starts at
  // 63 minutes. Freshness must be rebased instead of copied verbatim.
  assert.equal(page.lastBarTime, start + 9 * 7 * 60);
  assert.equal(page.minimumFreshBarTime, aggregatedLastBarTime);
});

test("MT5 2m aggregation also publishes instead of dropping base metadata", async () => {
  requested.length = 0;
  const page = await new HistoricalDataService().loadHistoryPage({
    symbol: "EURUSD",
    timeframe: "2m",
    limit: 10,
  });

  assert.equal(requested[0]?.timeframe, "1m");
  assert.equal(requested[0]?.limit, 21);
  assert.equal(page.authoritative, true);
  assert.equal(page.freshnessKnown, true);
  assert.equal(page.candles.length, 10);
  assert.equal(page.lastBarTime, page.candles[page.candles.length - 1]!.time);
  assert.equal(page.minimumFreshBarTime, page.lastBarTime);
  assert.equal(canPublishMt5HistoryPage(page), true);
});
