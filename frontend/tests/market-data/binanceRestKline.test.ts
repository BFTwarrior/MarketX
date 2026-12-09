import assert from "node:assert/strict";
import test from "node:test";

import { binanceRestKlineToCandle } from "../../src/services/market-data/binanceRestKline";

const row = [
  1_800_000_000_000,
  "100.5",
  "101.0",
  "99.5",
  "100.8",
  "12.5",
  1_800_000_059_999,
];

test("REST kline rows map onto unified candles", () => {
  const candle = binanceRestKlineToCandle(row, 1_800_000_120_000);
  assert.deepEqual(candle, {
    time: 1_800_000_000,
    open: 100.5,
    high: 101,
    low: 99.5,
    close: 100.8,
    volume: 12.5,
    closed: true,
  });
});

test("the bar that is still forming stays open", () => {
  const candle = binanceRestKlineToCandle(row, 1_800_000_030_000);
  assert.equal(candle?.closed, false);
});

test("malformed rows are rejected instead of replacing a good candle", () => {
  assert.equal(binanceRestKlineToCandle([1, 2, 3], Date.now()), null);
  assert.equal(
    binanceRestKlineToCandle(
      [1_800_000_000_000, "x", "1", "1", "1", "1", 1_800_000_059_999],
      Date.now(),
    ),
    null,
  );
  assert.equal(
    binanceRestKlineToCandle(
      [1_800_000_000_000, "1", "1", "1", "1", "1", Number.NaN],
      Date.now(),
    ),
    null,
  );
});

test("a missing volume column degrades to zero rather than NaN", () => {
  const candle = binanceRestKlineToCandle(
    [1_800_000_000_000, "1", "1", "1", "1", "n/a", 1_800_000_059_999],
    Date.now(),
  );
  assert.equal(candle?.volume, 0);
});
