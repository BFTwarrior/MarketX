import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { test } from "node:test";
import type { MarketDataEvent } from "../../src/types";
import { PublicExchangeProvider } from "../../src/services/market-data/providers/PublicExchangeProvider";
import { fetchPublicSpotCatalog } from "../../src/services/market-data/publicExchangeData";

test("partial catalog failures retry without re-requesting fresh instruments", async t => {
  let attempts = 0;
  let recovered = false;
  t.mock.method(globalThis, "fetch", async (address: string) => {
    attempts++;
    if (address.includes("gateio")) {
      return Response.json([{ id: "BTC_USDT", base: "BTC", quote: "USDT", trade_status: "tradable" }]);
    }
    if (!recovered || !address.includes("binance")) throw Error("Offline");
    return Response.json({ symbols: [
      { symbol: "BTCUSDT", baseAsset: "BTC", quoteAsset: "USDT", status: "TRADING" },
    ] });
  });
  const [first, concurrent] = await Promise.all([fetchPublicSpotCatalog(), fetchPublicSpotCatalog()]);
  equal(attempts, 5);
  deepStrictEqual(first, concurrent);
  equal(first.length, 1);
  recovered = true;
  const next = await fetchPublicSpotCatalog();
  deepStrictEqual(next.map(s => s.provider).sort(), ["binance", "gate"]);
  equal(attempts, 9);
});

test("a working ticker cannot hide an unavailable candle subscription", async t => {
  t.mock.method(globalThis, "fetch", async (address: string) => {
    if (address.includes("tickers")) return Response.json([{ currency_pair: "BTC_USDT", last: "10" }]);
    throw Error("Failed candle request");
  });
  const events: MarketDataEvent[] = [];
  const provider = new PublicExchangeProvider("gate", event => events.push(event));
  try {
    provider.subscribe({ symbol: "GATE:BTC_USDT", channels: ["ticker", "kline"], timeframe: "1m" });
    provider.connect();
    await setImmediate();
    ok(events.some(e => e.type === "quotes"));
    ok(events.some(e => e.type === "status" && e.status === "error" && e.error?.includes("candle")));
    equal(events.some(e => e.type === "status" && e.status === "connected"), false);
  } finally {
    provider.disconnect();
  }
});

test("a candle failure clears after the next successful poll without losing the quote subscription", async t => {
  const symbol = "GATE:BTC_USDT";
  const events: MarketDataEvent[] = [];
  const observations: string[] = [];
  let offline = true;
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(globalThis, "fetch", async (address: string) => {
    if (address.includes("tickers")) return Response.json([{ currency_pair: "BTC_USDT", last: "10" }]);
    return Response.json(offline ? [] : [["1797481920", "100", "10", "12", "9", "11", "10", "false"]]);
  });
  const provider = new PublicExchangeProvider("gate", e => events.push(e), batch => {
    for (const item of batch) observations.push((item.timeframe ?? "ticker") + ":" + item.state);
  });
  provider.subscribeMany([
    { symbol, channels: ["ticker"] },
    { symbol, channels: ["kline"], timeframe: "1m" },
  ]);
  try {
    provider.connect();
    await setImmediate();
    ok(observations.includes("1m:failed"));
    ok(observations.includes("ticker:ok"));
    offline = false;
    t.mock.timers.tick(5000);
    await setImmediate();
    ok(observations.includes("1m:ok"));
    ok(events.some(e => e.type === "status" && e.status === "connected"));
    provider.unsubscribe(symbol);
    t.mock.timers.tick(5000);
    await setImmediate();
    equal(events.filter(e => e.type === "candle").length, 2);
    provider.unsubscribe(symbol, "1m");
    ok(observations.includes("1m:removed"));
  } finally {
    provider.disconnect();
  }
});
