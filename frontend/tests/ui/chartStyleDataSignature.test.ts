import assert from "node:assert/strict";
import test from "node:test";
import { chartStyleDataSignature } from "../../src/components/chart/runtime/chartStyleDataSignature";
import type { Candle } from "../../src/types";

function candles(rows: Array<[number, number, number, number, number]>): Candle[] {
  return rows.map(([time, open, high, low, close]) => ({ time, open, high, low, close, volume: 0 }));
}

const BASE = candles([
  [1000, 100, 110, 95, 105],
  [1300, 105, 120, 103, 118],
  [1600, 118, 125, 112, 120],
]);

test("identical data produces an identical signature", () => {
  assert.equal(chartStyleDataSignature(BASE), chartStyleDataSignature([...BASE]));
});

test("an intraday correction to the forming candle changes the signature", () => {
  // High revises upward on the last bar while length/first/last time stay put —
  // the old length+close signature missed exactly this case.
  const revised = candles([
    [1000, 100, 110, 95, 105],
    [1300, 105, 120, 103, 118],
    [1600, 118, 128, 112, 120],
  ]);
  assert.notEqual(chartStyleDataSignature(BASE), chartStyleDataSignature(revised));
});

test("a middle-bar history correction changes the signature", () => {
  const corrected = candles([
    [1000, 100, 110, 95, 105],
    [1300, 105, 120, 103, 117],
    [1600, 118, 125, 112, 120],
  ]);
  assert.notEqual(chartStyleDataSignature(BASE), chartStyleDataSignature(corrected));
});

test("an open flip that reverses the column colour changes the signature", () => {
  // close >= open flips to close < open for the last bar: close unchanged, so
  // only an open-sensitive signature can catch the column repaint.
  const flipped = candles([
    [1000, 100, 110, 95, 105],
    [1300, 105, 120, 103, 118],
    [1600, 126, 125, 112, 120],
  ]);
  assert.notEqual(chartStyleDataSignature(BASE), chartStyleDataSignature(flipped));
});

test("a low revision changes the signature", () => {
  const revised = candles([
    [1000, 100, 110, 95, 105],
    [1300, 105, 120, 103, 118],
    [1600, 118, 125, 108, 120],
  ]);
  assert.notEqual(chartStyleDataSignature(BASE), chartStyleDataSignature(revised));
});

test("a quote change below one tick changes the signature", () => {
  // High-precision instruments (forex): the fifth decimal moves but the value
  // is identical once rounded to two decimals — the signature must still flip.
  const base = candles([[1000, 1.23451, 1.23499, 1.23401, 1.23451]]);
  const revised = candles([[1000, 1.23451, 1.23499, 1.23401, 1.23452]]);
  assert.notEqual(chartStyleDataSignature(base), chartStyleDataSignature(revised));
});

test("the empty series has a stable signature", () => {
  assert.equal(chartStyleDataSignature([]), chartStyleDataSignature([]));
});
