import assert from "node:assert/strict";
import { test } from "node:test";

import type { Candle } from "../../src/types";
import {
  buildLineBreakStepData,
  buildLineBreakStyleData,
} from "../../src/components/chart/runtime/nonTimeStyleProjection";

function fromCloses(closes: readonly number[], times?: readonly number[]): Candle[] {
  return closes.map((close, index) => {
    const open = index === 0 ? close : closes[index - 1];
    return {
      time: times?.[index] ?? 1_700_000_000 + index * 60,
      open,
      high: Math.max(open, close),
      low: Math.min(open, close),
      close,
      volume: 100,
    };
  });
}

test("Line Break projection maps confirmed lines to ordered directed segments", () => {
  const projected = buildLineBreakStyleData(fromCloses([100, 101, 102, 103, 104, 100]));

  assert.deepEqual(projected, [
    { time: 1_700_000_000, sourceIndex: 1, sourceTime: 1_700_000_060, from: 100, to: 101, direction: 1 },
    { time: 1_700_000_075, sourceIndex: 2, sourceTime: 1_700_000_120, from: 101, to: 102, direction: 1 },
    { time: 1_700_000_150, sourceIndex: 3, sourceTime: 1_700_000_180, from: 102, to: 103, direction: 1 },
    { time: 1_700_000_225, sourceIndex: 4, sourceTime: 1_700_000_240, from: 103, to: 104, direction: 1 },
    { time: 1_700_000_300, sourceIndex: 5, sourceTime: 1_700_000_300, from: 104, to: 100, direction: -1 },
  ]);
});

test("Line Break projection returns no bars for an empty or stationary series", () => {
  assert.deepEqual(buildLineBreakStyleData([]), []);
  assert.deepEqual(buildLineBreakStyleData(fromCloses([100, 100, 100])), []);
});

test("Line Break slots stay evenly spaced across irregular source-candle times", () => {
  const candles = fromCloses(
    [100, 101, 102, 103, 104],
    [1_700_000_000, 1_700_000_060, 1_700_010_000, 1_700_010_060, 1_700_100_000],
  );
  const projected = buildLineBreakStyleData(candles);

  assert.equal(projected.length, 4);
  assert.deepEqual(projected.map((bar) => bar.sourceIndex), [1, 2, 3, 4]);
  assert.deepEqual(
    projected.map((bar) => bar.sourceTime),
    candles.slice(1).map((candle) => candle.time),
  );
  const gaps = projected.slice(1).map((bar, index) => bar.time - projected[index].time);
  assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1);
});

test("Line Break step path keeps price anchors, direction colors, and source times", () => {
  const projected = buildLineBreakStyleData(fromCloses([100, 101, 102, 103, 104, 100]));
  const steps = buildLineBreakStepData(projected, "up", "down");

  assert.deepEqual(steps, [
    { time: 1_699_999_925, value: 100, color: "up", sourceTime: 1_700_000_060 },
    { time: 1_700_000_000, value: 101, color: "up", sourceTime: 1_700_000_060 },
    { time: 1_700_000_075, value: 102, color: "up", sourceTime: 1_700_000_120 },
    { time: 1_700_000_150, value: 103, color: "up", sourceTime: 1_700_000_180 },
    { time: 1_700_000_225, value: 104, color: "up", sourceTime: 1_700_000_240 },
    { time: 1_700_000_300, value: 100, color: "down", sourceTime: 1_700_000_300 },
  ]);
});
