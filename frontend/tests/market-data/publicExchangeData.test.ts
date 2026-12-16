import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test, type TestContext } from "node:test";
import {
  fetchPublicExchangeCandles,
  fetchPublicExchangeQuotes,
  fetchPublicSpotCatalog,
} from "../../src/services/market-data/publicExchangeData";

const day = 86_400_000;

function intercept(t: TestContext, respond: (request: URL) => unknown[]) {
  t.mock.method(globalThis, "fetch", async (address: string) => {
    const url = new URL(address);
    if (url.hostname !== "api.bitget.com") throw new Error("Other venue offline");
    return Response.json({ data: respond(url), code: "00000" });
  });
}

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
