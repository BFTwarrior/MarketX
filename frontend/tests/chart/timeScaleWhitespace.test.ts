import assert from "node:assert/strict";
import test from "node:test";
import {
  TIME_SCALE_WHITESPACE_BARS,
  candleIntervalSeconds,
  timeScaleWhitespacePoints,
} from "../../src/components/chart/timeScaleWhitespace";

const START = 1_792_155_600;

function candlesAt(startTime: number, intervalSeconds: number, count: number) {
  return Array.from({ length: count }, (_, index) => ({
    time: startTime + index * intervalSeconds,
  }));
}

test("timeScaleWhitespacePoints projects one interval past the newest candle", () => {
  const points = timeScaleWhitespacePoints(candlesAt(START, 900, 3), 4);
  assert.deepEqual(
    points.map((point) => point.time),
    [START + 2700, START + 3600, START + 4500, START + 5400],
  );
});

test("timeScaleWhitespacePoints defaults to the stable whitespace window", () => {
  const points = timeScaleWhitespacePoints(candlesAt(START, 900, 2));
  assert.equal(points.length, TIME_SCALE_WHITESPACE_BARS);
  assert.equal(points[0].time, START + 1800);
  assert.equal(
    points[TIME_SCALE_WHITESPACE_BARS - 1].time,
    START + 900 + TIME_SCALE_WHITESPACE_BARS * 900,
  );
});

test("timeScaleWhitespacePoints carries no value, so no series can draw it", () => {
  for (const point of timeScaleWhitespacePoints(candlesAt(START, 900, 3), 2)) {
    assert.deepEqual(Object.keys(point), ["time"]);
  }
});

test("timeScaleWhitespacePoints stays empty without a usable interval", () => {
  assert.deepEqual(timeScaleWhitespacePoints([], 8), []);
  assert.deepEqual(timeScaleWhitespacePoints(candlesAt(START, 900, 1), 8), []);
  assert.deepEqual(timeScaleWhitespacePoints(candlesAt(START, 900, 3), 0), []);
  assert.deepEqual(timeScaleWhitespacePoints(candlesAt(START, 900, 3), -1), []);
});

test("candleIntervalSeconds reads the newest usable delta", () => {
  assert.equal(candleIntervalSeconds(candlesAt(START, 900, 5)), 900);
  assert.equal(candleIntervalSeconds(candlesAt(START, 86_400, 5)), 86_400);
  assert.equal(candleIntervalSeconds([]), null);
  assert.equal(candleIntervalSeconds(candlesAt(START, 900, 1)), null);
});

test("candleIntervalSeconds ignores a trailing duplicate timestamp", () => {
  const candles = candlesAt(START, 900, 3);
  candles.push({ time: candles[candles.length - 1].time });
  assert.equal(candleIntervalSeconds(candles), 900);
  assert.equal(timeScaleWhitespacePoints(candles, 1)[0].time, START + 2700);
});
