import assert from "node:assert/strict";
import { test } from "node:test";

import type { Candle } from "../../src/types";
import {
  heikinAshi,
  toCandles,
  toGradientLine,
  toLine,
  withAlpha,
} from "../../src/components/chart/runtime/chartStyleTransforms";
import { CHART_CHART_STYLES } from "../../src/store/chartSettingsModel";
import {
  writeStyleSeriesData,
  type StyleDataWriteContext,
} from "../../src/components/chart/runtime/writeStyleSeriesData";

/**
 * Wiring test for the overlay data writers. The projection helpers themselves
 * (toCandles, heikinAshi, buildRenkoStyleData, ...) already have their own unit
 * tests, so this file does not re-test the algorithms: it pins WHICH helper each
 * style routes through and WITH WHICH ARGUMENTS, which no existing test covered.
 *
 * Not covered here: clearOverlayWhenCandlesEmpty runs in the hook before the
 * data-signature check, so a unit test of writeStyleSeriesData cannot observe it.
 */

const UP = "#26a69a";
const DOWN = "#ef5350";

function flatCandles(count = 5): Candle[] {
  return Array.from({ length: count }, (_unused, index) => ({
    time: 1_700_000_000 + index * 60,
    open: 100,
    high: 101,
    low: 99,
    close: 100,
    volume: 1_000,
  }));
}

/**
 * Line Break needs real reversal pressure before it emits an element: a flat
 * series produces an empty projection, which routes into the clearing branch
 * instead of the source-time branch this fixture exists for.
 */
function zigzagCandles(): Candle[] {
  const closes = [100, 110, 120, 130, 105, 95, 85, 95, 105, 115, 125, 115];
  return closes.map((close, index) => ({
    time: 1_700_000_000 + index * 60,
    open: index === 0 ? close : closes[index - 1],
    high: Math.max(close, index === 0 ? close : closes[index - 1]) + 1,
    low: Math.min(close, index === 0 ? close : closes[index - 1]) - 1,
    close,
    volume: 1_000,
  }));
}
/** Candles whose first bar is bullish, so the columns colour is predictable. */
function risingCandles(count = 3): Candle[] {
  return Array.from({ length: count }, (_unused, index) => ({
    time: 1_700_000_000 + index * 60,
    open: 100,
    high: 111,
    low: 99,
    close: 110,
    volume: 1_000,
  }));
}

function makeSeries() {
  const setDataCalls: unknown[][] = [];
  const series = {
    setData: (data: unknown[]) => {
      setDataCalls.push(data);
    },
  };
  return { series, setDataCalls };
}

function makeChart(range: { from: number; to: number } | null = null) {
  return {
    timeScale: () => ({ getVisibleLogicalRange: () => range }),
  };
}

function write(
  overrides: Partial<StyleDataWriteContext> & Pick<StyleDataWriteContext, "chart" | "series" | "style" | "candles">,
): Map<number, number> {
  const sourceTimeRef = { current: new Map<number, number>() };
  writeStyleSeriesData({
    upColor: UP,
    downColor: DOWN,
    rangeSize: null,
    sourceTime: sourceTimeRef,
    ...overrides,
  });
  return sourceTimeRef.current;
}

test("columns writes both candle colours at the measured 0.5 fill alpha", () => {
  const { series, setDataCalls } = makeSeries();
  write({
    chart: makeChart() as never,
    series: series as never,
    style: "columns",
    candles: risingCandles(),
  });

  assert.equal(setDataCalls.length, 1);
  const points = setDataCalls[0] as Array<{ color: string; value: number }>;
  assert.equal(points.length, 3);
  assert.equal(points[0].value, 110);
  // Equal to the helper output, so the routing is right...
  assert.equal(points[0].color, withAlpha(UP, 0.5));
  // ...and different from the raw colour, so the alpha really is applied.
  // Without this second line, changing COLUMN_FILL_ALPHA to 1 stays green.
  assert.notEqual(points[0].color, UP);
  assert.equal(points[0].color, "rgba(38, 166, 154, 0.5)");
});

test("line reads the visible logical range it is handed instead of assuming one", () => {
  // toGradientLine colours each point against the min/max close INSIDE the
  // visible window, so the only observable proof that the range argument was
  // forwarded is to move the window and watch the stops move with it.
  //
  // Fixture: the global minimum (index 0, 50) and the global maximum (index 9,
   // 200) both sit OUTSIDE the window [2, 6]. Inside it the minimum is index 2
  // (104) and the maximum index 6 (120).
  const closes = [50, 60, 104, 108, 112, 116, 120, 100, 90, 200];
  const candles: Candle[] = closes.map((close, index) => ({
    time: 1_700_000_000 + index * 60,
    open: close,
    high: close + 1,
    low: close - 1,
    close,
    volume: 1_000,
  }));

  const recorded = makeSeries();
  write({
    chart: makeChart({ from: 2, to: 6 }) as never,
    series: recorded.series as never,
    style: "line",
    candles,
  });
  assert.equal(recorded.setDataCalls.length, 1);
  const points = recorded.setDataCalls[0] as Array<{ color: string }>;

  // The window's own extremes carry the two stops...
  assert.equal(points[2].color, "#00bce5");
  assert.equal(points[6].color, "#d500f9");

  // ...but those two stops are NOT the proof: a clamped ratio reaches them from
  // either anchor set, so they stay green even when the range is ignored.
  // The discriminating point is one OUTSIDE the window whose close falls strictly
  // between the window's min and max, because there the two anchor sets disagree.
  //   index 7 (close 100): window [2..6] min 104 / max 120 -> ratio clamps to 0,
  //   index 9 (close 200): whole series min 50 / max 200 -> ratio 0.67 there.
  // So index 7 is cyan from the window and NOT cyan from the whole series.
  assert.equal(
    points[7].color,
    "#00bce5",
    "index 7 sits below the window minimum, so the window clamps it to the low stop",
  );

  const wholeSeries = toGradientLine(candles, 0, candles.length - 1);
  assert.notEqual(
    points[7].color,
    wholeSeries[7].color,
    "index 7 must be coloured from the visible window, not from the whole series",
  );
});


test("line falls back to the whole series when the chart reports no visible range", () => {
  const { series, setDataCalls } = makeSeries();
  write({
    chart: makeChart(null) as never,
    series: series as never,
    style: "line",
    candles: flatCandles(6),
  });

  assert.equal(setDataCalls.length, 1);
  assert.equal((setDataCalls[0] as unknown[]).length, 6);
});

test("range clears the overlay once instead of painting a phantom element", () => {
  const { series, setDataCalls } = makeSeries();
  write({
    chart: makeChart() as never,
    series: series as never,
    style: "range",
    candles: flatCandles(1),
    rangeSize: null,
  });

  // Exactly one write, and it is the empty array: a wrong write followed by a
  // clearing write would still look correct if only the last call were checked.
  assert.equal(setDataCalls.length, 1);
  assert.deepEqual(setDataCalls[0], []);
});

test("lineBreak clears the overlay and stale source times when its projection is empty", () => {
  const { series, setDataCalls } = makeSeries();
  const sourceTime = { current: new Map<number, number>() };
  const context = {
    chart: makeChart() as never,
    series: series as never,
    style: "lineBreak" as const,
    upColor: UP,
    downColor: DOWN,
    rangeSize: null,
    sourceTime,
  };

  writeStyleSeriesData({ ...context, candles: zigzagCandles() });
  const populatedSourceTime = sourceTime.current;
  assert.ok(populatedSourceTime.size > 0, "non-empty projection must populate source times");
  assert.ok(setDataCalls[0].length > 0, "non-empty projection must be written first");

  writeStyleSeriesData({ ...context, candles: flatCandles(1) });

  assert.equal(setDataCalls.length, 2);
  assert.deepEqual(setDataCalls[1], []);
  assert.notEqual(sourceTime.current, populatedSourceTime, "empty projection must replace the source-time map");
  assert.deepEqual([...sourceTime.current], [], "empty projection must clear stale source times");
});

const SOURCE_TIME_CASES = [
  { style: "lineBreak", candles: zigzagCandles },
  { style: "renko", candles: () => flatCandles(12) },
  { style: "kagi", candles: () => flatCandles(12) },
  { style: "pointAndFigure", candles: () => flatCandles(12) },
] as const;

for (const { style, candles } of SOURCE_TIME_CASES) {
  test(`${style} replaces the source-time map instead of mutating it`, () => {
    const { series, setDataCalls } = makeSeries();
    const sourceTime = { current: new Map<number, number>([[1, 1]]) };
    const original = sourceTime.current;

    writeStyleSeriesData({
      chart: makeChart() as never,
      series: series as never,
      style,
      candles: candles(),
      upColor: UP,
      downColor: DOWN,
      rangeSize: 1,
      sourceTime,
    });

    // The writer must swap the map object: mutating the existing one would leave
    // the hook reading a stale reference, which no other assertion would catch.
    assert.notEqual(sourceTime.current, original, "source-time map must be replaced");
    assert.equal(setDataCalls.length, 1);
    assert.equal(sourceTime.current.size, (setDataCalls[0] as unknown[]).length);
  });
}

test("bars and heikinAshi each call their own transform", () => {
  // These two produce the same OHLC shape, so only a value comparison tells them
  // apart: swapping one transform for the other would still write a valid array.
  const candles = zigzagCandles();

  const bars = makeSeries();
  write({ chart: makeChart() as never, series: bars.series as never, style: "bars", candles });
  assert.deepEqual(bars.setDataCalls[0], toCandles(candles));

  const heikin = makeSeries();
  write({ chart: makeChart() as never, series: heikin.series as never, style: "heikinAshi", candles });
  assert.deepEqual(heikin.setDataCalls[0], heikinAshi(candles));
});

test("the line-like styles share the plain close-only writer", () => {
  const candles = zigzagCandles();
  for (const style of ["lineWithMarkers", "stepLine", "area", "baseline"] as const) {
    const { series, setDataCalls } = makeSeries();
    write({ chart: makeChart() as never, series: series as never, style, candles });
    assert.equal(setDataCalls.length, 1, `${style} must write once`);
    assert.deepEqual(setDataCalls[0], toLine(candles), `${style} must draw the close line`);
  }
});

test("every paintable style reaches exactly one writer", () => {
  // A misspelt or dropped key in the writer table would leave the lookup
  // undefined; the typed table catches that at compile time, and this catches it
  // at run time if the table is ever assembled dynamically.
  const unreachableStyles = new Set([
    "candles",
    "hollowCandles",
    "volumeCandles",
    "volumeFootprint",
    "timePriceOpportunity",
    "sessionVolumeProfile",
  ]);
  const paintable = CHART_CHART_STYLES.filter((style) => !unreachableStyles.has(style));
  assert.equal(paintable.length, 15, "the catalogue should expose 15 paintable styles");

  for (const style of paintable) {
    const { series, setDataCalls } = makeSeries();
    write({
      chart: makeChart({ from: 0, to: 9 }) as never,
      series: series as never,
      style,
      candles: zigzagCandles(),
      rangeSize: 1,
    });
    assert.equal(setDataCalls.length, 1, `${style} must write exactly once`);
  }
});
test("styles painted by another writer throw instead of drawing something plausible", () => {
  // Two groups share the same guard for different reasons:
  //  - candles / hollowCandles are painted by the main candlestick series, whose
  //    colours come from effectiveCandleOptions;
  //  - volumeCandles / volumeFootprint / timePriceOpportunity /
  //    sessionVolumeProfile are membership-locked in the catalogue.
  // Neither group can legitimately reach this writer, so reaching it is a caller
  // bug and must surface as an error rather than as a plausible series.
  const unreachableStyles = [
    "candles",
    "hollowCandles",
    "volumeCandles",
    "volumeFootprint",
    "timePriceOpportunity",
    "sessionVolumeProfile",
  ] as const;

  for (const style of unreachableStyles) {
    const { series, setDataCalls } = makeSeries();
    assert.throws(
      () => write({
        chart: makeChart() as never,
        series: series as never,
        style,
        candles: risingCandles(),
      }),
      /overlay writer must not run/,
      `${style} must refuse to paint`,
    );
    assert.equal(setDataCalls.length, 0, `${style} must not write before throwing`);
  }
});
