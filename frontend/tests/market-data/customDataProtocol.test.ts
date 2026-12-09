import assert from "node:assert/strict";
import test from "node:test";

const { parseCustomDataPayload } = require("../../src/services/market-data/customDataProtocol") as typeof import("../../src/services/market-data/customDataProtocol");

const validPayload = {
  candles: [
    { time: 120, open: 10, high: 13, low: 9, close: 12, volume: 3, closed: false },
    { time: 60, open: 8, high: 11, low: 7, close: 10, volume: 2, closed: true },
    { time: 120, open: 11, high: 14, low: 10, close: 13, volume: 4, closed: true },
  ],
  quote: { last: 13, timestamp: 1_700_000_000_000, high: 14, low: 7, bid: 12.9, ask: 13.1 },
};

test("parseCustomDataPayload sorts candles and keeps the last candle for duplicate times", () => {
  const parsed = parseCustomDataPayload(validPayload);
  assert.deepEqual(parsed.candles, [
    { time: 60, open: 8, high: 11, low: 7, close: 10, volume: 2, closed: true },
    { time: 120, open: 11, high: 14, low: 10, close: 13, volume: 4, closed: true },
  ]);
  assert.deepEqual(parsed.quote, {
    last: 13, timestamp: 1_700_000_000_000, high: 14, low: 7, bid: 12.9, ask: 13.1,
  });
});

test("quote leaves optional prices absent instead of manufacturing values", () => {
  const parsed = parseCustomDataPayload({
    candles: [{ time: 60, open: 1, high: 2, low: 1, close: 2, volume: 0 }],
    quote: { last: 2, timestamp: 1_700_000_000_000 },
  });
  assert.deepEqual(parsed.quote, { last: 2, timestamp: 1_700_000_000_000 });
  assert.equal("prevClose" in parsed.quote!, false);
  assert.equal("bid" in parsed.quote!, false);
  assert.equal("ask" in parsed.quote!, false);
});

test("rejects missing candles, malformed records, and non-finite values", () => {
  assert.throws(() => parseCustomDataPayload({ quote: { last: 1, timestamp: 1_700_000_000_000 } }));
  assert.throws(() => parseCustomDataPayload({ candles: [null] }));
  assert.throws(() => parseCustomDataPayload({ candles: [{ time: 60, open: 1, high: Infinity, low: 0, close: 1, volume: 0 }] }));
  assert.throws(() => parseCustomDataPayload({ candles: [{ time: 60, open: 1, high: 2, low: 0, close: 1, volume: NaN }] }));
});

test("rejects invalid OHLC ordering and invalid candle time units", () => {
  assert.throws(() => parseCustomDataPayload({
    candles: [{ time: 60, open: 10, high: 9, low: 8, close: 8.5, volume: 1 }],
  }));
  assert.throws(() => parseCustomDataPayload({
    candles: [{ time: 1_700_000_000_000, open: 1, high: 2, low: 0, close: 1, volume: 1 }],
  }));
});

test("rejects invalid quote timestamps and quote values", () => {
  const candles = [{ time: 60, open: 1, high: 2, low: 0, close: 1, volume: 1 }];
  assert.throws(() => parseCustomDataPayload({ candles, quote: { last: 1, timestamp: 1_700_000_000 } }));
  assert.throws(() => parseCustomDataPayload({ candles, quote: { last: 1, timestamp: 1_700_000_000_000, bid: Number.NaN } }));
  assert.throws(() => parseCustomDataPayload({ candles, quote: { last: 1, timestamp: 1_700_000_000_000, ask: Number.POSITIVE_INFINITY } }));
});
