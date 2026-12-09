import assert from "node:assert/strict";
import { test } from "node:test";

import type { Candle } from "../../src/types";
import {
  rangeBars,
  rangeBoxes,
  resolveRangeSize,
} from "../../src/components/chart/runtime/nonTime/range";

/** A candle from an explicit OHLC, so intrabar paths are controllable. */
function candle(time: number, open: number, high: number, low: number, close: number): Candle {
  return { time, open, high, low, close, volume: 100 };
}

test("range bars have exactly the configured height", () => {
  const bars = rangeBars([candle(1, 100, 103, 99, 102)], { rangeSize: 1 });
  assert.ok(bars.length > 0);
  for (const bar of bars) {
    assert.equal(bar.high - bar.low, 1);
    assert.equal(Math.abs(bar.close - bar.open), 1);
  }
});

test("range bars are contiguous", () => {
  const bars = rangeBars([candle(1, 100, 105, 99, 104)], { rangeSize: 1 });
  assert.ok(bars.length >= 2);
  for (let i = 1; i < bars.length; i += 1) {
    assert.equal(bars[i].open, bars[i - 1].close, `bar ${i} must open at bar ${i - 1}'s close`);
  }
});

test("a single tick crossing several ranges yields the full run of bars", () => {
  // One candle that runs 100 -> 105 without retracing must produce 5 bars, not 1.
  const bars = rangeBars([candle(1, 100, 105, 100, 105)], { rangeSize: 1 });
  assert.equal(bars.length, 5);
  assert.equal(bars.every((bar) => bar.direction === 1), true);
  assert.deepEqual(
    bars.map((bar) => [bar.open, bar.close]),
    [[100, 101], [101, 102], [102, 103], [103, 104], [104, 105]],
  );
});

test("range bar direction follows the side the move completed on", () => {
  const down = rangeBars([candle(1, 100, 100, 97, 97)], { rangeSize: 1 });
  assert.equal(down.length, 3);
  assert.equal(down.every((bar) => bar.direction === -1), true);
});

test("range bars ignore moves shorter than one range", () => {
  const bars = rangeBars([candle(1, 100, 100.4, 99.7, 100.2)], { rangeSize: 1 });
  assert.deepEqual(bars, []);
});

test("range bars are indexed 1-based and carry the source candle", () => {
  const bars = rangeBars([candle(1, 100, 102, 100, 102)], { rangeSize: 1 });
  bars.forEach((bar, position) => {
    assert.equal(bar.index, position + 1);
    assert.equal(bar.sourceIndex, 0);
    assert.equal(bar.sourceTime, 1);
  });
});

test("range size modes resolve like the other converters", () => {
  const candles = [candle(1, 100, 102, 99, 101), candle(2, 101, 103, 100, 102)];
  assert.equal(resolveRangeSize(candles, { rangeSize: 2 }), 2);
  assert.equal(
    resolveRangeSize(candles, { rangeSize: 1, rangeSizeType: "percentage" }),
    1.02, // 1% of 102
  );
  assert.ok(resolveRangeSize(candles, { rangeSize: 2, rangeSizeType: "atr" }) > 0);
});

test("range rejects a degenerate range size", () => {
  assert.deepEqual(rangeBars([], { rangeSize: 1 }), []);
  assert.deepEqual(rangeBars([candle(1, 100, 101, 99, 100)], { rangeSize: 0 }), []);
});

test("range boxes mirror the bar OHLC", () => {
  const bars = rangeBars([candle(1, 100, 102, 100, 102)], { rangeSize: 1 });
  const boxes = rangeBoxes(bars);
  assert.equal(boxes.length, bars.length);
  boxes.forEach((box, position) => {
    assert.equal(box.open, bars[position].open);
    assert.equal(box.close, bars[position].close);
    assert.equal(box.time, bars[position].sourceTime);
  });
});