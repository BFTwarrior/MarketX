import assert from "node:assert/strict";
import { test } from "node:test";

import type { Candle } from "../../src/types";
import { renkoBricks } from "../../src/components/chart/runtime/nonTime/renko";
import {
  buildKagiStyleData,
  buildPointAndFigureStyleData,
  buildRangeStyleData,
  buildRenkoStyleData,
  projectRangeSlots,
} from "../../src/components/chart/runtime/nonTimeStyleProjection";

function candlesWithJump(): Candle[] {
  return Array.from({ length: 5 }, (_unused, index) => ({
    time: 1_700_000_000 + index * 60,
    open: index < 3 ? 100 : index === 3 ? 100 : 130,
    high: index === 3 ? 130 : index === 4 ? 140 : 101,
    low: 99,
    close: index === 3 ? 130 : index === 4 ? 140 : 100,
    volume: 1_000,
  }));
}

function assertStrictlyIncreasing(times: readonly number[]): void {
  for (let index = 1; index < times.length; index += 1) {
    assert.ok(times[index] > times[index - 1]);
  }
  assert.equal(new Set(times).size, times.length);
}

test("range projection gives every bar a unique ordered slot and keeps source references", () => {
  const candles = candlesWithJump();
  const source = { sourceIndex: 3, sourceTime: candles[3].time };
  const slots = projectRangeSlots([source, source, source], candles);
  assert.equal(slots.length, 3);
  assertStrictlyIncreasing(slots.map((slot) => slot.time));
  assert.deepEqual(slots.map(({ sourceIndex, sourceTime }) => ({ sourceIndex, sourceTime })), [
    { sourceIndex: 3, sourceTime: candles[3].time },
    { sourceIndex: 3, sourceTime: candles[3].time },
    { sourceIndex: 3, sourceTime: candles[3].time },
  ]);
});

test("range projection rejects invalid or mismatched source references", () => {
  const candles = candlesWithJump();
  assert.deepEqual(projectRangeSlots([
    { sourceIndex: -1, sourceTime: candles[0].time },
  ], candles), []);
  assert.deepEqual(projectRangeSlots([
    { sourceIndex: 0, sourceTime: Number.NaN },
  ], candles), []);
  assert.deepEqual(projectRangeSlots([
    { sourceIndex: 0, sourceTime: candles[1].time },
  ], candles), []);
});

test("range bars use the supplied fixed price step and preserve OHLC validity", () => {
  const data = buildRangeStyleData(candlesWithJump(), 10);
  assert.ok(data.length > 0);
  assertStrictlyIncreasing(data.map((bar) => bar.time));
  for (const bar of data) {
    assert.equal(bar.high - bar.low, 10);
    assert.ok(bar.high >= bar.open && bar.high >= bar.close);
    assert.ok(bar.low <= bar.open && bar.low <= bar.close);
  }
  for (let index = 1; index < data.length; index += 1) {
    assert.equal(data[index].open, data[index - 1].close);
  }
});

test("Renko projection separates bricks completed by one candle and retains their source", () => {
  const candles = candlesWithJump().slice(0, 4);
  const options = { brickSize: 10, useHighLow: true };
  const data = buildRenkoStyleData(candles, options);
  const bricks = renkoBricks(candles, options);
  assert.ok(data.length > 1);
  assert.equal(data.length, bricks.length);
  assertStrictlyIncreasing(data.map((brick) => brick.time));
  assert.deepEqual(data.map(({ sourceIndex, sourceTime }) => ({ sourceIndex, sourceTime })), [
    { sourceIndex: 3, sourceTime: candles[3].time },
    { sourceIndex: 3, sourceTime: candles[3].time },
    { sourceIndex: 3, sourceTime: candles[3].time },
  ]);
});

test("Kagi projection gives the live endpoint its own slot when it shares a source bar", () => {
  const candle = candlesWithJump()[0];
  const data = buildKagiStyleData([candle], { reversalAmount: 10 });
  assert.equal(data.length, 2);
  assertStrictlyIncreasing(data.map((vertex) => vertex.time));
  assert.deepEqual(data.map(({ sourceIndex, sourceTime }) => ({ sourceIndex, sourceTime })), [
    { sourceIndex: 0, sourceTime: candle.time },
    { sourceIndex: 0, sourceTime: candle.time },
  ]);
});

test("Point & Figure projection assigns ordered unique slots per column", () => {
  const candles = candlesWithJump();
  const data = buildPointAndFigureStyleData(candles, { boxSize: 10, reversal: 3 });
  assert.ok(data.length > 0);
  assertStrictlyIncreasing(data.map((column) => column.time));
  assert.deepEqual(data.map((column) => column.index), data.map((_column, index) => index + 1));
  assert.ok(data.every((column) => column.boxSize === 10));
  assert.ok(data.every((column) => candles[column.sourceIndex]?.time === column.sourceTime));
});

test("empty, single-candle, and invalid-size inputs paint no phantom ranges", () => {
  assert.deepEqual(buildRangeStyleData([], 10), []);
  assert.deepEqual(buildRangeStyleData(candlesWithJump().slice(0, 1), 10), []);
  assert.deepEqual(buildRangeStyleData(candlesWithJump(), 0), []);
  assert.deepEqual(buildRangeStyleData(candlesWithJump(), Number.NaN), []);
  const badCandle = candlesWithJump();
  badCandle[2] = { ...badCandle[2], high: Number.NaN };
  assert.deepEqual(buildRangeStyleData(badCandle, 10), []);
  assert.deepEqual(projectRangeSlots([], candlesWithJump()), []);
  assert.deepEqual(projectRangeSlots([{ sourceIndex: 0, sourceTime: 0 }], []), []);
});
