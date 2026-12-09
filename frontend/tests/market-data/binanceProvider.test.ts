import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import test from "node:test";

const loader = Module as unknown as { _resolveFilename: (request: string, ...args: unknown[]) => string };
const resolve = loader._resolveFilename;
loader._resolveFilename = (request, ...args) => resolve.call(Module,
  request.startsWith("@/") ? path.resolve(__dirname, "../../src", request.slice(2)) : request, ...args);
const { BinanceProvider } = require("../../src/services/market-data/providers/BinanceProvider") as typeof import("../../src/services/market-data/providers/BinanceProvider");
const { replaceMarketSymbols, BINANCE_BTCUSDT_PREVIEW } = require("../../src/services/market-data/symbols") as typeof import("../../src/services/market-data/symbols");

class Socket {
  static OPEN = 1;
  static CONNECTING = 0;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  send() {}
  close() { this.readyState = 3; this.onclose?.(); }
}

test("native Binance interval labels stay native when derived intervals share their source",()=>{
  const provider=new BinanceProvider() as unknown as {normalizeKline:(message:Record<string,unknown>)=>import("../../src/types").MarketDataEvent};
  for(const timeframe of ["1m","5m"] as const) {
    const event=provider.normalizeKline({k:{s:"BTCUSDT",i:timeframe,t:120000,o:"10",h:"12",l:"9",c:"11",v:"2",x:false}});
    assert.equal(event.type,"candle");
    if(event.type==="candle")assert.equal(event.timeframe,timeframe);
  }
});

test("REST fallback uses exchange symbols and publishes both sides of a candle rollover", async () => {
  const previousSocket = globalThis.WebSocket;
  const previousFetch = globalThis.fetch;
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  replaceMarketSymbols([BINANCE_BTCUSDT_PREVIEW]);
  const requests: string[] = [];
  const events: import("../../src/types").MarketDataEvent[] = [];
  const previousNow = Date.now;
  const now = 1_800_000_000_000;
  Date.now = () => now;
  const start = Math.floor(now / 60_000) * 60_000;
  globalThis.fetch = (async (url) => {
    requests.push(String(url));
    return new Response(JSON.stringify([
      [start - 60_000,"100","102","99","101","2",start - 1],
      [start,"101","103","100","102","1",start + 59_999],
    ]));
  }) as typeof fetch;
  const provider = new BinanceProvider({onEvent: (event) => events.push(event)});
  try {
    provider.subscribe({symbol:"BINANCE:BTCUSDT",timeframe:"1m",channels:["kline"]});
    await new Promise(setImmediate);
    assert.equal(new URL(requests[0]).searchParams.get("symbol"), "BTCUSDT");
    const candles = events.filter((event) => event.type === "candle");
    assert.equal(candles.length, 2);
    assert.deepEqual(candles.map((event) => [event.symbol, event.candle.time, event.candle.closed]), [
      ["BINANCE:BTCUSDT", (start - 60_000)/1000, true],
      ["BINANCE:BTCUSDT", start/1000, false],
    ]);
  } finally {
    provider.disconnect();
    Date.now = previousNow;
    globalThis.WebSocket = previousSocket;
    globalThis.fetch = previousFetch;
  }
});

test("monthly fallback keeps Binance's case-sensitive interval", async () => {
  const previousSocket = globalThis.WebSocket;
  const previousFetch = globalThis.fetch;
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  replaceMarketSymbols([BINANCE_BTCUSDT_PREVIEW]);
  const requests: string[] = [];
  globalThis.fetch = (async (url) => { requests.push(String(url)); return new Response("[]"); }) as typeof fetch;
  const provider = new BinanceProvider();
  try {
    provider.subscribe({symbol:"BINANCE:BTCUSDT",timeframe:"1M",channels:["kline"]});
    await new Promise(setImmediate);
    assert.equal(requests.length, 1);
    assert.equal(new URL(requests[0]).searchParams.get("interval"), "1M");
  } finally {
    provider.disconnect();
    globalThis.WebSocket = previousSocket;
    globalThis.fetch = previousFetch;
  }
});

test("late REST responses cannot publish after disconnect", async () => {
  const previousSocket = globalThis.WebSocket;
  const previousFetch = globalThis.fetch;
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  replaceMarketSymbols([BINANCE_BTCUSDT_PREVIEW]);
  let complete!: (response: Response) => void;
  globalThis.fetch = (() => new Promise<Response>((resolve) => { complete = resolve; })) as typeof fetch;
  const events: import("../../src/types").MarketDataEvent[] = [];
  const provider = new BinanceProvider({onEvent: (event) => events.push(event)});
  try {
    provider.subscribe({symbol:"BINANCE:BTCUSDT",timeframe:"1m",channels:["kline"]});
    provider.disconnect();
    complete(new Response(JSON.stringify([[Date.now(),"1","2","1","2","1",Date.now()+60_000]])));
    await new Promise(setImmediate);
    assert.equal(events.filter((event) => event.type === "candle").length, 0);
    assert.equal(events[events.length - 1]?.type, "status");
    assert.equal((events[events.length - 1] as {status: string}).status, "disconnected");
  } finally {
    provider.disconnect();
    globalThis.WebSocket = previousSocket;
    globalThis.fetch = previousFetch;
  }
});
