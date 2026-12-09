import assert from "node:assert/strict";
import { test } from "node:test";

import {
  aggregateCandles,
  aggregateTimeframe,
  seedTimeframeAggregationSource,
  updateAggregatedTimeframe,
} from "../../src/services/market-data/timeframeAggregation";
import type { MarketCandle } from "../../src/types/marketData";

const candle = (time: number, open: number, high = open, low = open, close = open, volume = 1): MarketCandle => ({
  time,
  open,
  high,
  low,
  close,
  volume,
  closed: true,
});

const bars = (count: number, start: number, stepSeconds: number): MarketCandle[] =>
  Array.from({ length: count }, (_, index) => candle(start + index * stepSeconds, index + 1));

test("aggregates a UTC bucket in chronological order and deduplicates source bars", () => {
  const result = aggregateCandles([
    candle(0, 10, 13, 9, 12, 1),
    candle(60, 11, 14, 10, 13, 3),
    candle(60, 11, 14, 10, 13, 3),
    candle(60, 11, 16, 8, 15, 5),
  ], 2);

  assert.deepEqual(result, [candle(0, 10, 16, 8, 15, 6)]);
});

test("does not publish partial or synthetic candles for missing source minutes", () => {
  const result = aggregateCandles([
    candle(0, 10),
    candle(60, 11),
    candle(180, 13),
    candle(240, 14),
  ], 3);

  assert.deepEqual(result, []);
});

test("retains an updating open bucket and closes it only when every base bar is closed", () => {
  const result = aggregateCandles([
    candle(0, 10, 12, 9, 11),
    { ...candle(60, 11, 15, 10, 14), closed: false },
  ], 2);

  assert.deepEqual(result, [{ ...candle(0, 10, 15, 9, 14, 2), closed: false }]);
});

test("publishes a new UTC bucket immediately from its first real open source candle", () => {
  assert.deepEqual(
    aggregateCandles([{ ...candle(120, 12, 13, 11, 12.5, 4), closed: false }], 2),
    [{ ...candle(120, 12, 13, 11, 12.5, 4), closed: false }],
  );
});

test("seeds realtime aggregation from history and replaces the current UTC bucket", () => {
  seedTimeframeAggregationSource("TEST:2M", "1m", [
    candle(0, 10, 12, 9, 11, 2),
  ]);

  assert.deepEqual(
    updateAggregatedTimeframe("TEST:2M", "2m", { ...candle(60, 11, 14, 10, 13, 3), closed: false }),
    { ...candle(0, 10, 14, 9, 13, 5), closed: false },
  );
});

test("builds 10m, 45m, and 3H bars from the configured real minute sources", () => {
  const minuteBars = Array.from({ length: 45 }, (_, index) =>
    candle(index * 60, index, index + 2, index - 1, index + 1, 1),
  );
  const fiveMinuteBars = Array.from({ length: 36 }, (_, index) =>
    candle(index * 300, index, index + 3, index - 2, index + 2, 5),
  );

  assert.equal(aggregateTimeframe(minuteBars.slice(0, 10), "10m")[0].volume, 10);
  assert.equal(aggregateTimeframe(fiveMinuteBars.slice(0, 9), "45m")[0].volume, 45);
  assert.equal(aggregateTimeframe(fiveMinuteBars, "3H")[0].volume, 180);
});

test("builds 3D and 2W buckets from full 5m windows instead of trapping them inside one day", () => {
  // Both dates are aligned to the Unix epoch for their bucket width, so the
  // first bucket is expected to start exactly at the supplied first bar.
  const start = Date.UTC(2026, 0, 1) / 1000;

  const threeDays = aggregateTimeframe(bars(864, start, 300), "3D");
  assert.equal(threeDays.length, 1);
  assert.equal(threeDays[0].time, start);
  assert.equal(threeDays[0].volume, 864);

  const twoWeeks = aggregateTimeframe(bars(4032, start, 300), "2W");
  assert.equal(twoWeeks.length, 1);
  assert.equal(twoWeeks[0].time, start);
  assert.equal(twoWeeks[0].volume, 4032);
});

test("anchors a 30-day month-width bucket to the Unix epoch", () => {
  // "1M" is a native catalog interval and is not routed through the aggregation
  // proxy, so exercise the same 30-day bucket arithmetic directly.
  const start = Date.UTC(2025, 11, 8) / 1000;
  const result = aggregateCandles(bars(8640, start, 300), 8640, 300);
  assert.equal(result.length, 1);
  assert.equal(result[0].time, start);
  assert.equal(result[0].volume, 8640);
});

test("keeps 7m buckets anchored to UTC midnight for a day that does not start at the epoch", () => {
  const dayStart = Date.UTC(2026, 0, 2) / 1000;
  const result = aggregateCandles(bars(7, dayStart, 60), 7);
  assert.equal(result.length, 1);
  assert.equal(result[0].time, dayStart);
  assert.equal(result[0].volume, 7);
});

test("keeps day-divisible widths anchored to UTC midnight on a non-epoch day", () => {
  const dayStart = Date.UTC(2026, 0, 2) / 1000;
  const result = aggregateCandles(bars(9, dayStart, 300), 9, 300);
  assert.equal(result.length, 1);
  assert.equal(result[0].time, dayStart);
  assert.equal(result[0].volume, 9);
});

test("intentionally drops the 5-minute end-of-day remainder of a 7m day", () => {
  const dayStart = Date.UTC(2026, 0, 2) / 1000;
  const result = aggregateCandles(bars(1440, dayStart, 60), 7);

  // 1,440 minutes = 205 complete 7-minute buckets plus a 5-minute remainder.
  // The remainder is not published as a short bar: it would need the missing
  // source minutes invented, and the next day restarts at 00:00.
  assert.equal(result.length, 205);
  assert.equal(result[0].time, dayStart);
  assert.equal(result.at(-1)?.time, dayStart + 204 * 7 * 60);
});
