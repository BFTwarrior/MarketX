import { marketSymbolFromPublicSpot } from "../../src/services/market-data/symbols";
import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test, type TestContext } from "node:test";
import {
  fetchPublicExchangeCandles,
  fetchPublicExchangeQuotes,
  fetchPublicSpotCatalog,
  fetchPublicSpot30dTurnover,
} from "../../src/services/market-data/publicExchangeData";

const day = 86_400_000;

function intercept(t: TestContext, respond: (request: URL) => unknown[]) {
  t.mock.method(globalThis, "fetch", async (address: string) => {
    const url = new URL(address);
    if (url.hostname !== "api.bitget.com") throw new Error("Other venue offline");
    return Response.json({ data: respond(url), code: "00000" });
  });
}

function interceptGate(t: TestContext, respond: (request: URL) => unknown) {
  t.mock.method(globalThis, "fetch", async (address: string) => {
    const url = new URL(address);
    if (url.hostname !== "api.gateio.ws") throw new Error("Other venue offline");
    return Response.json(respond(url));
  });
}

test("Gate candles are read in Gate's column order: [time, quoteVol, close, high, low, open, baseVol, closed]", async (t) => {
  const now = 18000 * day;
  t.mock.method(Date, "now", () => now);
  const open = 100;
  interceptGate(t, () => [
    [String(now / 1000), "5000", "110", "115", "95", String(open), "50", "false"],
  ]);
  const bars = await fetchPublicExchangeCandles("gate", "BTC_USDT", "1m", 1);
  equal(bars.length, 1);
  equal(bars[0].time, now / 1000);
  deepStrictEqual(
    { open: bars[0].open, high: bars[0].high, low: bars[0].low, close: bars[0].close, volume: bars[0].volume },
    { open: 100, high: 115, low: 95, close: 110, volume: 50 },
  );
  equal(bars[0].closed, false);
});

test("Gate tickers map to quotes and recover the open from the 24h percentage", async (t) => {
  interceptGate(t, () => [
    {
      currency_pair: "BTC_USDT", last: "110", change_percentage: "10",
      high_24h: "115", low_24h: "95", base_volume: "50", quote_volume: "5000",
      highest_bid: "109.9", lowest_ask: "110.1",
    },
    { currency_pair: "ETH_USDT", last: "0", change_percentage: "-3" },
  ]);
  const symbols = [marketSymbolFromPublicSpot("gate", "BTC_USDT")];
  const quotes = await fetchPublicExchangeQuotes("gate", symbols);
  const quote = quotes.get("GATE:BTC_USDT");
  equal(quote?.last, 110);
  equal(quote?.volume, 50);
  equal(quote?.quoteVolume24h, 5000);
  ok(Math.abs((quote?.open ?? 0) - 100) < 1e-9);
  ok(Math.abs((quote?.changePct ?? 0) - 10) < 1e-9);
});

test("the exact 90-day boundary splits 205 historical bars into 100, 100 and 5", async (t) => {
  const now = 18000 * day;
  t.mock.method(Date, "now", () => now);
  const boundary = now - 90 * day;
  const pages: number[] = [];
  intercept(t, ({ pathname, searchParams }) => {
    equal(pathname.split("/").at(-1), "history-candles");
    const count = Number(searchParams.get("limit"));
    pages.push(count);
    const cursor = Number(searchParams.get("endTime"));
    return Array.from({ length: count }, (_, offset) => [
      Math.floor((cursor - 1) / 60000) * 60000 - offset * 60000, 5, 8, 3, 6, 15,
    ]);
  });
  const bars = await fetchPublicExchangeCandles("bitget", "ETHUSDT", "1m", 205, boundary / 1000);
  deepStrictEqual(pages, [100, 100, 5]);
  equal(bars.length, 205);
  equal(bars.at(-1)?.time, boundary / 1000 - 60);
  ok(bars.every((bar, i) => i === 0 || bars[i - 1].time + 60 === bar.time));
});

test("empty recent results switch once from a full page to historical limits", async (t) => {
  const requests: string[] = [];
  intercept(t, (url) => {
    requests.push(url.pathname.split("/").at(-1) + "/" + url.searchParams.get("limit"));
    if (requests.length > 2) throw new Error("Repeated empty page");
    return [];
  });
  await fetchPublicExchangeCandles("bitget", "ETHUSDT", "1m", 1200);
  deepStrictEqual(requests, ["candles/1000", "history-candles/100"]);
});

test("catalog and quotes preserve the venue amount including zero for Reality pairs", async (t) => {
  const instruments = ["RABC", "RXYZ", "ETH"].map((baseCoin, index) => ({
    baseCoin, quoteCoin: "USDT", symbol: baseCoin + "USDT", category: "SPOT",
    status: "online", isReality: index < 2 ? "yes" : "no",
  }));
  intercept(t, (url) => url.pathname.endsWith("/instruments") ? instruments :
    instruments.map(({ symbol }, i) => ({
      symbol, turnover24h: 901, lastPrice: 15, volume24h: 2,
      platformTurnover24h: ["78", "0", undefined][i],
    })));
  const pairs = await fetchPublicSpotCatalog();
  equal(pairs.length, 3);
  const result = await fetchPublicExchangeQuotes("bitget", pairs);
  for (const [i, instrument] of instruments.entries()) {
    const id = "BITGET:" + instrument.symbol;
    equal(Boolean(pairs.find(p => p.id === id)?.realityToken), i !== 2);
    equal(result.get(id)?.quoteVolume24h, [78, 0, 901][i]);
  }
});

function gateRow(seconds: number, closed = true) {
  return [String(seconds), "100", "12", "13", "10", "11", "8", String(closed)];
}

test("Gate keeps 100 unique minute opens and excludes the inclusive cursor on the next page", async t => {
  const start = 1797481920;
  let page = 0;
  interceptGate(t, ({ searchParams: params }) => {
    if (++page === 1) {
      equal(params.get("limit"), "100");
      return Array.from({ length: 100 }, (_, i) => gateRow(start + i * 60)).reverse();
    }
    equal(params.has("limit"), false);
    equal(params.get("to"), String(start - 1));
    equal(params.get("from"), String(start - 120));
    return [gateRow(start - 120), gateRow(start - 60)];
  });
  const bars = await fetchPublicExchangeCandles("gate", "BTC_USDT", "1m", 100);
  deepStrictEqual(bars.map(b => b.time), Array.from({ length: 100 }, (_, i) => start + i * 60));
  const older = await fetchPublicExchangeCandles("gate", "BTC_USDT", "1m", 2, bars[0].time);
  deepStrictEqual(older.map(b => b.time), [start - 120, start - 60]);
});

test("Gate sums 30 distinct complete UTC days in seconds and ignores the open day", async t => {
  const today = 20000 * day;
  t.mock.method(Date, "now", () => today + 500);
  interceptGate(t, () => [
    ...Array.from({ length: 32 }, (_, i) => gateRow((today - i * day) / 1000)),
    gateRow(today / 1000 - 86400),
  ]);
  equal(await fetchPublicSpot30dTurnover("gate", "BTC_USDT"), 3000);
});

test("Gate derives chart and live 3m and 2H bars from aligned native candles", async t => {
  const start = 20000 * 86400;
  interceptGate(t, ({ searchParams: params }) => {
    const minute = params.get("interval") === "1m";
    if (!minute) equal(params.get("interval"), "1h");
    return Array.from({ length: minute ? 3 : 2 }, (_, i) => gateRow(start + i * (minute ? 60 : 3600)));
  });
  for (const interval of ["3m", "2H"] as const) {
    const [bar] = await fetchPublicExchangeCandles("gate", "BTC_USDT", interval, 1);
    equal(bar.time, start);
    equal(bar.volume, interval === "3m" ? 24 : 16);
    equal(bar.closed, true);
  }
});

test("Bitget 2H with a forming last hour is not marked closed", async t => {
  const now = 20000 * day;
  t.mock.method(Date, "now", () => now + 4000000);
  intercept(t, url => {
    equal(url.searchParams.get("interval"), "1H");
    return [[now + 3600000, 5, 9, 2, 7, 15], [now, 4, 7, 3, 6, 12]];
  });
  const [bar] = await fetchPublicExchangeCandles("bitget", "ETHUSDT", "2H", 1);
  deepStrictEqual(bar, { time: now / 1000, open: 4, high: 9, low: 2, close: 7, volume: 27, closed: false });
});
