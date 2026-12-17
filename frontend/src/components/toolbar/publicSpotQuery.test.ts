import assert from "node:assert/strict";
import { test } from "vitest";
import { publicSpotFromQuery } from "./publicSpotQuery";

test("accepts an explicitly separated Gate spot pair", () => {
  assert.deepEqual(publicSpotFromQuery("GATE:BTC_USDT"), {
    provider: "gate",
    providerSymbol: "BTC_USDT",
    id: "GATE:BTC_USDT",
    label: "Gate Spot",
  });
});

test("inserts Gate's underscore in a compact spot pair", () => {
  assert.deepEqual(publicSpotFromQuery("GATE:BTCUSDT"), {
    provider: "gate",
    providerSymbol: "BTC_USDT",
    id: "GATE:BTC_USDT",
    label: "Gate Spot",
  });
});

test("keeps the existing OKX separator and rejects underscores for Binance", () => {
  assert.equal(publicSpotFromQuery("OKX:BTC-USDT")?.providerSymbol, "BTC-USDT");
  assert.equal(publicSpotFromQuery("BINANCE:BTC_USDT"), null);
});
