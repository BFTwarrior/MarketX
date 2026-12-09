import assert from "node:assert/strict";
import { test } from "node:test";

import type { Candle } from "../../src/types";
import {
  kagiAverageTrueRange,
  kagiPolyline,
  kagiTurns,
  resolveKagiLineSize,
  resolveKagiReversal,
} from "../../src/components/chart/runtime/nonTime/kagi";

function fromCloses(closes: readonly number[]): Candle[] {
  return closes.map((close, index) => {
    const open = index === 0 ? close : closes[index - 1];
    return {
      time: 1_700_000_000 + index * 60,
      open,
      high: Math.max(open, close),
      low: Math.min(open, close),
      close,
      volume: 100,
    };
  });
}

test("kagi keeps a single leg while price does not retrace the reversal amount", () => {
  const result = kagiTurns(fromCloses([100, 101, 102, 101.5, 102.4]), { reversalAmount: 1 });
  assert.equal(result.turns.length, 1);
  assert.equal(result.currentDirection, 1);
  assert.equal(result.currentExtreme, 102.4);
});

test("kagi turns down when the retrace reaches the reversal amount", () => {
  const result = kagiTurns(fromCloses([100, 101, 102, 103, 102]), { reversalAmount: 1 });
  assert.equal(result.turns.length, 2);
  assert.equal(result.turns[1].price, 103);
  assert.equal(result.turns[1].direction, -1);
  assert.equal(result.currentDirection, -1);
  assert.equal(result.currentExtreme, 102);
});

test("kagi does not turn on a retrace short of the reversal amount", () => {
  const result = kagiTurns(fromCloses([100, 101, 102, 103, 102.5]), { reversalAmount: 1 });
  assert.equal(result.turns.length, 1);
  assert.equal(result.currentDirection, 1);
});

test("kagi yang state follows the direction leaving the turn", () => {
  const result = kagiTurns(fromCloses([100, 101, 102, 103, 101, 99]), { reversalAmount: 1 });
  const rising = result.turns.filter((turn) => turn.direction === 1);
  const falling = result.turns.filter((turn) => turn.direction === -1);
  assert.ok(rising.length >= 1);
  assert.ok(falling.length >= 1);
  // The segment that ENDED at a down turn was a rising (thick) segment.
  assert.equal(falling[0].wasYang, true);
});

test("kagi percentage reversal scales with each close", () => {
  assert.equal(resolveKagiReversal(200, { reversalAmount: 1, reversalType: "traditional" }), 1);
  assert.equal(resolveKagiReversal(200, { reversalAmount: 1, reversalType: "percentage" }), 2);
  // TradingView documents 1% as the Percentage (LTP) default.
  assert.equal(resolveKagiReversal(200, { reversalType: "percentage" }), 2);
});

/** Flat closes with a fixed true range per bar, so ATR is exactly the mean range. */
function rangeCandles(ranges: readonly number[]): Candle[] {
  return ranges.map((tr, index) => ({
    time: 1_700_000_000 + index * 60,
    open: 100,
    high: 100 + tr / 2,
    low: 100 - tr / 2,
    close: 100,
    volume: 100,
  }));
}

test("kagi ATR line size uses TradingView's 14-period default", () => {
  // Fifteen quiet bars, then five wide ones: ATR(14) averages nine 1s and five 3s.
  const candles = rangeCandles([...Array(15).fill(1), ...Array(5).fill(3)]);
  const size = resolveKagiLineSize(candles, { reversalType: "atr" });
  assert.ok(Math.abs(size - 24 / 14) < 1e-9, `got ${size}`);
  assert.ok(Math.abs(kagiAverageTrueRange(candles, 14) - 24 / 14) < 1e-9);
  // An explicit length overrides the default.
  assert.equal(resolveKagiLineSize(candles, { reversalType: "atr", atrLength: 5 }), 3);
});

test("kagi ATR mode turns on the ATR-sized retrace", () => {
  const candles = rangeCandles([...Array(15).fill(1), ...Array(5).fill(3)]);
  // Line size is 24/14; a flat series never retraces, so there is one turn.
  const flat = kagiTurns(candles, { reversalType: "atr" });
  assert.equal(flat.turns.length, 1);
  assert.equal(flat.currentExtreme, 100);
});

test("kagi line size is resolved once from the last close", () => {
  // TradingView applies the percentage to the most recent close "consistently
  // across all bars", so one size comes out for the whole series.
  const candles = rangeCandles([1, 1, 1, 1]);
  const series = candles.map((candle) => ({ ...candle, close: candle.close }));
  series[series.length - 1] = { ...series[series.length - 1], close: 200 };
  assert.equal(resolveKagiLineSize(series, { reversalType: "percentage" }), 2);
});

test("kagi traditional line size is the user value and has no default", () => {
  const candles = rangeCandles([1, 1, 1]);
  assert.equal(resolveKagiLineSize(candles, { reversalAmount: 7 }), 7);
  // No guessed default for the user-defined value.
  assert.equal(resolveKagiLineSize(candles, {}), 0);
});

test("kagi polyline advances one slot per turn and ends on the live extreme", () => {
  const result = kagiTurns(fromCloses([100, 101, 102, 103, 101, 99]), { reversalAmount: 1 });
  const polyline = kagiPolyline(result);
  assert.equal(polyline.length, result.turns.length + 1);
  polyline.forEach((vertex, position) => assert.equal(vertex.x, position));
  assert.equal(polyline[polyline.length - 1].price, result.currentExtreme);
});

test("kagi rejects a degenerate reversal amount", () => {
  const empty = kagiTurns([], { reversalAmount: 1 });
  assert.deepEqual(empty.turns, []);
  assert.deepEqual(kagiTurns(fromCloses([100, 101]), { reversalAmount: 0 }).turns, []);
  assert.deepEqual(kagiPolyline({ turns: [], currentExtreme: 0, currentDirection: 1 }), []);
});