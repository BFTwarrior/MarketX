import assert from "node:assert/strict";
import test from "node:test";
import {
  aggregateCalendarMonths,
  calendarBucketStart,
  calendarSourceBudget,
  isCalendarMonthTarget,
  monthIndex,
  monthStartSeconds,
} from "../../src/services/market-data/calendarMonthAggregation";
import type { MarketCandle } from "../../src/types/marketData";

/** Epoch seconds of a UTC month start, 1-indexed month like a human writes it. */
function monthStart(year: number, month: number): number {
  return Date.UTC(year, month - 1, 1) / 1000;
}

/** A monthly bar covering a whole month, with a recognisable OHLC. */
function monthBar(
  year: number,
  month: number,
  open: number,
  close: number,
  closed = true,
): MarketCandle {
  const high = Math.max(open, close);
  const low = Math.min(open, close);
  return {
    time: monthStart(year, month),
    open,
    high,
    low,
    close,
    volume: 1,
    closed,
  };
}

test("monthIndex and monthStartSeconds are exact inverses at month boundaries", () => {
  for (const [year, month] of [
    [2024, 1],
    [2024, 2], // leap year
    [2024, 12],
    [2025, 1],
  ] as const) {
    const start = monthStart(year, month);
    assert.equal(monthIndex(start), year * 12 + (month - 1));
    assert.equal(monthStartSeconds(monthIndex(start)), start);
  }
});

test("a timestamp inside a month maps to that month, not the next", () => {
  // 2024-03-31T23:59:59Z must stay in March even though it is 1s before April.
  const lastSecond = monthStart(2024, 4) - 1;
  assert.equal(monthIndex(lastSecond), monthIndex(monthStart(2024, 3)));
});

test("calendar buckets anchor to January so quarters stay on Q boundaries", () => {
  const jan2024 = 2024 * 12 + 0;
  assert.equal(calendarBucketStart(jan2024, 3), jan2024);
  assert.equal(calendarBucketStart(jan2024 + 1, 3), jan2024);
  assert.equal(calendarBucketStart(jan2024 + 2, 3), jan2024);
  assert.equal(calendarBucketStart(jan2024 + 3, 3), jan2024 + 3);
  // H2 starts in July.
  assert.equal(calendarBucketStart(jan2024 + 6, 6), jan2024 + 6);
});

test("a width that does not divide 12 is rejected instead of rolling", () => {
  assert.equal(isCalendarMonthTarget(3), true);
  assert.equal(isCalendarMonthTarget(6), true);
  assert.equal(isCalendarMonthTarget(12), true);
  assert.equal(isCalendarMonthTarget(4), false);
  assert.throws(() => aggregateCalendarMonths([], 4), RangeError);
  assert.throws(() => calendarBucketStart(0, 5), RangeError);
});

test("3M aggregates exactly three consecutive months into one bar", () => {
  const candles = [monthBar(2024, 1, 100, 110), monthBar(2024, 2, 110, 105), monthBar(2024, 3, 105, 130)];
  const bars = aggregateCalendarMonths(candles, 3);
  assert.equal(bars.length, 1);
  assert.deepEqual(bars[0], {
    time: monthStart(2024, 1),
    open: 100,
    high: 130,
    low: 100,
    close: 130,
    volume: 3,
    closed: true,
  });
});

test("February is bucketed by calendar, not by a 90-day offset", () => {
  // Q1 2024 starts 2024-01-01; a fixed 90-day bucket would end 2024-03-30 and
  // drop/duplicate days. The calendar bucket must contain exactly Jan/Feb/Mar.
  const candles = [
    monthBar(2024, 1, 1, 2),
    monthBar(2024, 2, 2, 3),
    monthBar(2024, 3, 3, 4),
    monthBar(2024, 4, 4, 5),
    monthBar(2024, 5, 5, 6),
    monthBar(2024, 6, 6, 7),
  ];
  const q = aggregateCalendarMonths(candles, 3);
  assert.deepEqual(q.map((bar) => bar.time), [monthStart(2024, 1), monthStart(2024, 4)]);
  assert.deepEqual(q.map((bar) => bar.close), [4, 7]);
});

test("a leap-year February does not shift the quarter", () => {
  // 2024-02 has 29 days. A 30-day month model would push 2024-03-01 into February.
  const candles = [monthBar(2024, 1, 10, 11), monthBar(2024, 2, 11, 12), monthBar(2024, 3, 12, 13)];
  const bars = aggregateCalendarMonths(candles, 3);
  assert.equal(bars.length, 1);
  assert.equal(bars[0]!.close, 13);
  assert.equal(bars[0]!.time, monthStart(2024, 1));
});

test("an incomplete quarter is dropped instead of published as complete", () => {
  // Only Jan + Feb: no Q1 bar, because publishing it would hide the missing March.
  const bars = aggregateCalendarMonths([monthBar(2024, 1, 1, 2), monthBar(2024, 2, 2, 3)], 3);
  assert.deepEqual(bars, []);
});

test("a hole inside a quarter drops the whole quarter", () => {
  const bars = aggregateCalendarMonths(
    [monthBar(2024, 1, 1, 2), monthBar(2024, 3, 3, 4)], // February missing
    3,
  );
  assert.deepEqual(bars, []);
});

test("the trailing forming bucket is published as not closed", () => {
  // Q1 fully formed, Q2 has only April so far and that bar is still live.
  const candles = [
    monthBar(2024, 1, 1, 2),
    monthBar(2024, 2, 2, 3),
    monthBar(2024, 3, 3, 4),
    monthBar(2024, 4, 4, 5, false),
  ];
  const bars = aggregateCalendarMonths(candles, 3);
  assert.equal(bars.length, 2);
  assert.equal(bars[0]!.closed, true);
  assert.equal(bars[1]!.closed, false);
  assert.equal(bars[1]!.time, monthStart(2024, 4));
  assert.equal(bars[1]!.close, 5);
});

test("6M and 12M straddle the year boundary correctly", () => {
  const year = Array.from({ length: 24 }, (_, offset) =>
    monthBar(2023 + Math.floor(offset / 12), (offset % 12) + 1, offset, offset + 1),
  );
  const halves = aggregateCalendarMonths(year, 6);
  assert.deepEqual(halves.map((bar) => bar.time), [
    monthStart(2023, 1),
    monthStart(2023, 7),
    monthStart(2024, 1),
    monthStart(2024, 7),
  ]);
  const years = aggregateCalendarMonths(year, 12);
  assert.deepEqual(years.map((bar) => bar.time), [monthStart(2023, 1), monthStart(2024, 1)]);
  assert.deepEqual(years.map((bar) => bar.volume), [12, 12]);
});

test("a re-sent month is a revision, not a second bar", () => {
  const bars = aggregateCalendarMonths(
    [
      monthBar(2024, 1, 1, 2),
      // February arrives twice: 99 is the stale value, 3 is the correction.
      monthBar(2024, 2, 2, 99),
      monthBar(2024, 2, 2, 3),
      monthBar(2024, 3, 3, 4),
    ],
    3,
  );
  assert.equal(bars.length, 1, "a duplicate month must not create a second quarter");
  // The revision (3) wins, and March closes at 4, so the Q1 high is 4 — not 99.
  assert.equal(bars[0]!.high, 4);
  assert.equal(bars[0]!.close, 4);
  assert.equal(bars[0]!.volume, 3, "only three months contribute volume");
});

test("the source budget covers every target bar plus one spare bucket", () => {
  assert.equal(calendarSourceBudget(3, 10), 33);
  assert.equal(calendarSourceBudget(12, 1), 24);
  assert.throws(() => calendarSourceBudget(3, 0), RangeError);
});
