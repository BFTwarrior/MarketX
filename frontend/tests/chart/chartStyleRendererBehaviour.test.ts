/**
 * Runtime renderer behaviour for the eight core K-line styles.
 *
 * Evidence for every expectation:
 * - `H:\shared\Codex\MT5-tradingview-parity\20261116-kline-selector\EVIDENCE.md`
 *   records the TradingView measurements this codebase was reconciled against
 *   (line/area/step series colors, thin bar rendering, column zero-baseline
 *   exclusion, baseline anchoring to the first visible bar, and thin OHLC ticks for range charts).
 * - The per-style source comments beside the bars, Heikin Ashi, line, area,
 *   baseline, columns, and range branches in
 *   `src/components/chart/runtime/useChartChartStyle.ts` cite the measured
 *   TradingView values inline.
 * - Heikin Ashi is TradingView's documented four-price average; the recurrence
 *   is restated in the assertions below.
 *
 * Scope note: `createSeries`, `OVERLAY_STYLES`, the `useChartChartStyle` React
 * hook, and every `chart.addSeries(...)` option (thinBars, lineWidth, colours,
 * autoscaleInfoProvider, baseValue subscription) are NOT covered here. They live
 * behind private module scope plus a live `IChartApi`, and this test stack has no
 * jsdom/@testing-library bridge. Claiming them would require copying the
 * implementation into the test, which would assert a copy rather than the
 * product. Those six areas are reported as uncovered instead.
 */

import test from "node:test";
import assert from "node:assert/strict";

import type { Candle } from "../../src/types";
import {
  heikinAshi,
  toCandles,
  toGradientLine,
  toLine,
  withAlpha,
} from "../../src/components/chart/runtime/chartStyleTransforms";
import { effectiveCandleOptions } from "../../src/components/chart/settings/chartSettingsOptions";
import type { ChartChartStyle } from "../../src/store/chartSettingsModel";

const TRANSPARENT = "rgba(0, 0, 0, 0)";

function candle(overrides: Partial<Candle> & Pick<Candle, "time">): Candle {
  return {
    open: 100,
    high: 101,
    low: 99,
    close: 100.5,
    volume: 10,
    ...overrides,
  };
}

/** A rising three-bar sequence plus one down bar, giving every recurrence a
 * distinct open/high/low/close so a swapped field cannot pass unnoticed. */
function fourBars(): Candle[] {
  return [
    candle({ time: 1_700_000_000, open: 10, high: 12, low: 9, close: 11 }),
    candle({ time: 1_700_000_900, open: 11, high: 14, low: 10, close: 13 }),
    candle({ time: 1_700_001_800, open: 13, high: 15, low: 12, close: 12.5 }),
    candle({ time: 1_700_002_700, open: 12.5, high: 13, low: 8, close: 9 }),
  ];
}

test("heikinAshi applies TradingView's four-price average and open/close recurrence", () => {
  const bars = fourBars();
  const result = heikinAshi(bars);

  assert.equal(result.length, bars.length);

  // Bar 0: open = (open + close)/2, close = (o+h+l+c)/4.
  const [first] = result;
  const firstClose = (10 + 12 + 9 + 11) / 4;
  const firstOpen = (10 + 11) / 2;
  assert.equal(first.open, firstOpen);
  assert.equal(first.close, firstClose);
  assert.equal(first.high, Math.max(12, firstOpen, firstClose));
  assert.equal(first.low, Math.min(9, firstOpen, firstClose));

  // Bar 1 onward: open = (previous HA open + previous HA close)/2, and the
  // synthetic open/close feed the high/low clamps.
  for (let index = 1; index < bars.length; index += 1) {
    const bar = bars[index];
    const previous = result[index - 1];
    const expectedClose = (bar.open + bar.high + bar.low + bar.close) / 4;
    const expectedOpen = (previous.open + previous.close) / 2;
    assert.equal(result[index].open, expectedOpen, `bar ${index} open`);
    assert.equal(result[index].close, expectedClose, `bar ${index} close`);
    assert.equal(
      result[index].high,
      Math.max(bar.high, expectedOpen, expectedClose),
      `bar ${index} high`,
    );
    assert.equal(
      result[index].low,
      Math.min(bar.low, expectedOpen, expectedClose),
      `bar ${index} low`,
    );
  }
});

test("heikinAshi keeps the source timestamps so the overlay stays on the candle grid", () => {
  const bars = fourBars();
  const result = heikinAshi(bars);
  assert.deepEqual(
    result.map((bar) => bar.time),
    bars.map((bar) => bar.time),
  );
});

test("heikinAshi never reports a high below open or close and never a low above them", () => {
  // The synthetic open/close can sit outside the raw bar range, which is exactly
  // where a naive max/min of only high/low would break the candle.
  const bars = [
    candle({ time: 1, open: 100, high: 100.2, low: 99.9, close: 100.1 }),
    candle({ time: 2, open: 100.1, high: 100.3, low: 100, close: 100.2 }),
  ];
  for (const bar of heikinAshi(bars)) {
    assert.ok(bar.high >= bar.open, "high must cover open");
    assert.ok(bar.high >= bar.close, "high must cover close");
    assert.ok(bar.low <= bar.open, "low must cover open");
    assert.ok(bar.low <= bar.close, "low must cover close");
  }
});

test("heikinAshi returns an empty series for no candles rather than a phantom bar", () => {
  assert.deepEqual(heikinAshi([]), []);
});

test("toCandles passes raw OHLC through unchanged for bars", () => {
  // American bars (bars) plots the untouched OHLC values; baseline uses close values.
  const bars = fourBars();
  const result = toCandles(bars);

  assert.equal(result.length, bars.length);
  for (let index = 0; index < bars.length; index += 1) {
    assert.deepEqual(
      { ...result[index] },
      {
        time: bars[index].time,
        open: bars[index].open,
        high: bars[index].high,
        low: bars[index].low,
        close: bars[index].close,
      },
      `bar ${index}`,
    );
  }
});

test("toCandles drops volume, keeping the overlay payload to the five chart fields", () => {
  const [point] = toCandles([candle({ time: 1, volume: 12_345 })]);
  assert.equal(Object.hasOwn(point, "volume"), false);
  assert.deepEqual(Object.keys(point).sort(), ["close", "high", "low", "open", "time"]);
});

test("toLine projects the close only, for the line and area styles", () => {
  // Line / Area styles plot the close, not the mid or the open.
  const bars = fourBars();
  const result = toLine(bars);

  assert.equal(result.length, bars.length);
  for (let index = 0; index < bars.length; index += 1) {
    assert.deepEqual(
      { ...result[index] },
      { time: bars[index].time, value: bars[index].close },
      `bar ${index}`,
    );
  }
});

test("toLine keeps every timestamp even when the close repeats", () => {
  // A flat market must still produce one point per bar; dropping equal values
  // would leave gaps in the line.
  const bars = [
    candle({ time: 1, close: 50 }),
    candle({ time: 2, close: 50 }),
    candle({ time: 3, close: 50 }),
  ];
  assert.deepEqual(
    toLine(bars).map((point) => point.time),
    [1, 2, 3],
  );
});

test("toGradientLine maps visible lows to cyan and visible highs to magenta", () => {
  const bars = [
    candle({ time: 1, close: 5 }),
    candle({ time: 2, close: 10 }),
    candle({ time: 3, close: 15 }),
  ];
  const result = toGradientLine(bars, 0, 2);
  assert.deepEqual(result.map(({ value, color }) => ({ value, color })), [
    { value: 5, color: "#00bce5" },
    { value: 10, color: "#6b5eef" },
    { value: 15, color: "#d500f9" },
  ]);
});

test("toGradientLine derives its endpoints from the visible logical range", () => {
  const bars = [
    candle({ time: 1, close: 0 }),
    candle({ time: 2, close: 10 }),
    candle({ time: 3, close: 20 }),
    candle({ time: 4, close: 30 }),
  ];
  const result = toGradientLine(bars, 1, 2);
  assert.equal(result[0].color, "#00bce5", "off-screen lower values clamp to the low stop");
  assert.equal(result[1].color, "#00bce5");
  assert.equal(result[2].color, "#d500f9");
  assert.equal(result[3].color, "#d500f9", "off-screen higher values clamp to the high stop");
});

test("toGradientLine centers a flat visible range and keeps timestamps", () => {
  const bars = [candle({ time: 1, close: 10 }), candle({ time: 2, close: 10 })];
  const result = toGradientLine(bars, 0, 1);
  assert.deepEqual(result.map(({ time, color }) => ({ time, color })), [
    { time: 1, color: "#6b5eef" },
    { time: 2, color: "#6b5eef" },
  ]);
});

test("withAlpha converts a measured 6-digit hex to the TradingView fill alpha", () => {
  // #2962ff is TradingView's default line colour; the area fill fades
  // 0.25 -> 0.06 and the baseline gradient uses 0.07 / 0.135 / 0.
  assert.equal(withAlpha("#2962ff", 0.25), "rgba(41, 98, 255, 0.25)");
  assert.equal(withAlpha("#2962ff", 0.06), "rgba(41, 98, 255, 0.06)");
  assert.equal(withAlpha("#26a69a", 0.07), "rgba(38, 166, 154, 0.07)");
  assert.equal(withAlpha("#ef5350", 0), "rgba(239, 83, 80, 0)");
});

test("withAlpha is case-insensitive and trims surrounding whitespace", () => {
  assert.equal(withAlpha("  #2962FF  ", 0.5), "rgba(41, 98, 255, 0.5)");
});

test("withAlpha passes non-hex colours through untouched instead of inventing a fill", () => {
  // The theme can hand over rgb()/rgba()/named colours; a silent rewrite would
  // paint the wrong tint.
  assert.equal(withAlpha("rgba(41, 98, 255, 0.5)", 0.2), "rgba(41, 98, 255, 0.5)");
  assert.equal(withAlpha("transparent", 0.2), "transparent");
  assert.equal(withAlpha("#abc", 0.2), "#abc");
  assert.equal(withAlpha("#2962ff80", 0.2), "#2962ff80");
});

const CORE_STYLES: ChartChartStyle[] = [
  "candles",
  "hollowCandles",
  "bars",
  "heikinAshi",
  "line",
  "area",
  "baseline",
  "columns",
];

const BASE_CANDLES = {
  upColor: "#26a69a",
  downColor: "#ef5350",
  borderUpColor: "#26a69a",
  borderDownColor: "#ef5350",
  wickUpColor: "#26a69a",
  wickDownColor: "#ef5350",
  borderVisible: true,
  wickVisible: true,
};

test("every core style keeps the main series available to the candle-options policy", () => {
  for (const style of CORE_STYLES) {
    const options = effectiveCandleOptions(style, BASE_CANDLES, "#26a69a", "#ef5350");
    assert.ok(options, `${style} must return candle options`);
  }
});

test("candles keeps the main series fully opaque", () => {
  const options = effectiveCandleOptions("candles", BASE_CANDLES, "#26a69a", "#ef5350");
  assert.deepEqual(options, BASE_CANDLES);
  for (const key of ["upColor", "downColor", "borderUpColor", "borderDownColor", "wickUpColor", "wickDownColor"] as const) {
    assert.notEqual(options[key], TRANSPARENT, `${key} must stay visible on the main series`);
  }
});

test("hollowCandles hides only the up body and keeps the down body plus both borders and wicks", () => {
  // TradingView's Hollow Candles: the rising candle is an outline, the falling candle
  // is filled, and both keep their border and wick colours.
  const options = effectiveCandleOptions("hollowCandles", BASE_CANDLES, "#26a69a", "#ef5350");

  assert.equal(options.upColor, TRANSPARENT, "up body must be empty");
  assert.equal(options.downColor, "#ef5350", "down body stays filled");
  assert.equal(options.borderUpColor, "#26a69a", "up border carries the outline");
  assert.equal(options.borderDownColor, "#ef5350");
  assert.equal(options.wickUpColor, "#26a69a", "up wick must stay visible");
  assert.equal(options.wickDownColor, "#ef5350");
  assert.equal(options.borderVisible, true);
});

test("hollowCandles reads the caller's body colours instead of hard-coded defaults", () => {
  const options = effectiveCandleOptions("hollowCandles", BASE_CANDLES, "#00ff00", "#ff0000");
  assert.equal(options.borderUpColor, "#00ff00");
  assert.equal(options.downColor, "#ff0000");
  assert.equal(options.borderDownColor, "#ff0000");
});

test("the six overlay styles make the main series fully transparent", () => {
  // bars / heikinAshi / line / area / baseline / columns paint on their own
  // overlay series. The main candlestick stays alive only as the anchor for
  // price lines, the last-price marker and coordinate conversion, so every one
  // of its six colours must be transparent or it would show through.
  const overlays: ChartChartStyle[] = [
    "bars",
    "heikinAshi",
    "line",
    "area",
    "baseline",
    "columns",
  ];
  for (const style of overlays) {
    const options = effectiveCandleOptions(style, BASE_CANDLES, "#26a69a", "#ef5350");
    for (const key of ["upColor", "downColor", "borderUpColor", "borderDownColor", "wickUpColor", "wickDownColor"] as const) {
      assert.equal(options[key], TRANSPARENT, `${style}.${key} must be transparent`);
    }
  }
});

test("overlay styles preserve unrelated candle options instead of rebuilding them", () => {
  // Only the colours are overridden; grid/scale/border flags must survive or the
  // main series would change behaviour while hidden.
  const options = effectiveCandleOptions("line", BASE_CANDLES, "#26a69a", "#ef5350");
  assert.equal(options.borderVisible, true);
});

test("the transparency policy is the only thing distinguishing candles from the overlay family", () => {
  const opaque = effectiveCandleOptions("candles", BASE_CANDLES, "#26a69a", "#ef5350");
  for (const style of ["bars", "heikinAshi", "line", "area", "baseline", "columns"] as ChartChartStyle[]) {
    const hidden = effectiveCandleOptions(style, BASE_CANDLES, "#26a69a", "#ef5350");
    assert.notDeepEqual(hidden, opaque, `${style} must differ from candles`);
    assert.deepEqual(
      Object.keys(hidden).sort(),
      Object.keys(opaque).sort(),
      `${style} must not add or drop option keys`,
    );
  }
});
