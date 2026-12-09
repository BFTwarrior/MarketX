import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import test from "node:test";

type ResolveFilename = (request: string, parent: unknown, isMain: boolean, options?: unknown) => string;
const moduleLoader = Module as unknown as { _resolveFilename: ResolveFilename };
const originalResolveFilename = moduleLoader._resolveFilename.bind(Module);
moduleLoader._resolveFilename = (request, parent, isMain, options) =>
  originalResolveFilename(
    request.startsWith("@/") ? path.resolve(__dirname, "../../src", request.slice(2)) : request,
    parent,
    isMain,
    options,
  );

const { HistoricalDataService } = require("../../src/services/market-data/HistoricalDataService") as {
  HistoricalDataService: new (options?: Record<string, unknown>) => {
    loadHistoryPage: (request: { symbol: string; timeframe: "2m"; limit: number; before?: number }) => Promise<{
      candles: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>;
      hasMore: boolean;
    }>;
  };
};

test("2m history requests enough real 1m bars and aggregates UTC OHLCV", async () => {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    urls.push(url.toString());
    return {
      ok: true,
      status: 200,
      json: async () => [
        [0, "10", "12", "9", "11", "2"],
        [60_000, "11", "14", "10", "13", "3"],
        [120_000, "13", "15", "12", "14", "4"],
      ],
    } as Response;
  }) as typeof fetch;

  try {
    const service = new HistoricalDataService({ binanceRequestTimeoutMs: 100 });
    const result = await service.loadHistoryPage({ symbol: "BINANCE:BTCUSDT", timeframe: "2m", limit: 1 });
    assert.equal(urls.length, 1);
    assert.equal(new URL(urls[0]).searchParams.get("interval"), "1m");
    assert.equal(new URL(urls[0]).searchParams.get("limit"), "3");
    assert.deepEqual(result.candles, [{
      time: 0,
      open: 10,
      high: 14,
      low: 9,
      close: 13,
      volume: 5,
      closed: true,
    }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("insufficient nonempty source history cannot masquerade as a successful empty aggregate", async()=>{
  const originalFetch=globalThis.fetch;
  globalThis.fetch=(async()=>({ok:true,status:200,json:async()=>[[0,"10","12","9","11","2"]]} as Response)) as typeof fetch;
  try {
    await assert.rejects(new HistoricalDataService().loadHistoryPage({symbol:"BINANCE:BTCUSDT",timeframe:"2m",limit:1}), /insufficient|No .*source/i);
  } finally { globalThis.fetch=originalFetch; }
});

test("an exhausted lower timeframe page does not advertise another aggregate page", async()=>{
  const originalFetch=globalThis.fetch;
  globalThis.fetch=(async()=>({ok:true,status:200,json:async()=>[[0,"10","12","9","11","2"],[60000,"11","14","10","13","3"]]} as Response)) as typeof fetch;
  try {
    const page=await new HistoricalDataService().loadHistoryPage({symbol:"BINANCE:BTCUSDT",timeframe:"2m",limit:1});
    assert.equal(page.candles.length,1);
    assert.equal(page.hasMore,false);
  } finally { globalThis.fetch=originalFetch; }
});

test("current REST source candle keeps an unfinished target bucket visible",async()=>{
  const originalFetch=globalThis.fetch;
  const originalNow=Date.now;
  Date.now=()=>120000+30000;
  globalThis.fetch=(async()=>({ok:true,status:200,json:async()=>[[120000,"10","12","9","11","2",179999]]} as Response)) as typeof fetch;
  try {
    const page=await new HistoricalDataService().loadHistoryPage({symbol:"BINANCE:BTCUSDT",timeframe:"2m",limit:1});
    assert.equal(page.candles[0]?.time,120);
    assert.equal((page.candles[0] as {closed?:boolean}).closed,false);
  } finally { globalThis.fetch=originalFetch; Date.now=originalNow; }
});
