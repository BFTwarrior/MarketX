import assert from "node:assert/strict";
import { test } from "node:test";

import {
  CHART_FONT_FAMILY,
  MAIN_PRICE_SCALE_MARGINS,
  PRICE_SCALE_TICK_MARK_DENSITY,
  PRICE_SCALE_MIN_WIDTH,
  RIGHT_OFFSET_BARS,
  VOLUME_TYPICAL_BAR_FRACTION,
  candlestickOptions,
  crosshairOptions,
  currentPriceMarkerIsUp,
  getDefaultBarSpacing,
  gridOptions,
  indicatorSeriesPriceFormatOptions,
  layoutOptions,
  mainPriceScaleOptions,
  panePriceScaleOptions,
  timeScaleDefaults,
  timeScaleOptions,
  timeScaleRuntimeOptions,
  volumeAutoscaleInfo,
  volumeScaleCeiling,
} from "../../src/components/chart/chartVisualProfile";
import { chartColors } from "../../src/components/chart/chartTheme";

test("main chart keeps TradingView-like right offset and price scale width", () => {
  const defaults = timeScaleDefaults("15m");

  assert.equal(defaults.rightOffset, RIGHT_OFFSET_BARS);
  assert.equal(defaults.minBarSpacing > 0, true);
  assert.equal(PRICE_SCALE_MIN_WIDTH, 74);
  assert.equal(mainPriceScaleOptions("light").minimumWidth, 72);
  assert.equal(mainPriceScaleOptions("dark").minimumWidth, 74);
  assert.equal(panePriceScaleOptions("light").minimumWidth, 72);
  assert.equal(panePriceScaleOptions("dark").minimumWidth, 74);
});

test("chart axis default font size changes only for the light theme", () => {
  assert.equal(layoutOptions("dark").fontSize, 13);
  assert.equal(layoutOptions("light").fontSize, 12);
  // TradingView uses neutral near-white axis ink on dark charts and near-black
  // axis ink on light charts; each theme keeps price and time labels aligned.
  assert.equal(mainPriceScaleOptions("dark").textColor, "#f2f2f2");
  // Neutral near-black, matching TradingView's measured axis ink (RGB 15,15,15).
  assert.equal(mainPriceScaleOptions("light").textColor, "#0f0f0f");
  assert.equal(mainPriceScaleOptions("dark").textColor, layoutOptions("dark").textColor);
  assert.equal(chartColors("dark").axisText, "#b8b8b8");
  // TradingView fuses the axis with the plot: no vertical boundary line.
  assert.equal(mainPriceScaleOptions("light").borderVisible, false);
  assert.equal(panePriceScaleOptions("light").borderVisible, false);
  assert.equal(layoutOptions("light").fontFamily, CHART_FONT_FAMILY);
});

test("main chart does not reserve a default volume overlay band", () => {
  assert.equal(MAIN_PRICE_SCALE_MARGINS.bottom <= 0.1, true);
  assert.equal(MAIN_PRICE_SCALE_MARGINS.top <= 0.1, true);
});

test("all timeframes start with TradingView candle density and palette", () => {
  for (const timeframe of ["1m", "5m", "1H", "1D", "1M"] as const) {
    // Measured on TradingView 15m Alt+R default view: 3h (12 bars) = 72px -> 6px/bar.
    assert.equal(getDefaultBarSpacing(timeframe), 6);
  }

  const candles = candlestickOptions("dark", 5);
  assert.equal(candles.upColor, "#089981");
  assert.equal(candles.downColor, "#f23645");
  assert.equal(candles.wickUpColor, candles.upColor);
  assert.equal(candles.wickDownColor, candles.downColor);
  assert.equal(candles.borderVisible, false);
});

test("daily history window covers the TradingView one-year range on 24/7 markets", async () => {
  const { initialHistoryBars, historyPageBars } = await import(
    "../../src/services/market-data/historyPolicy.js"
  );
  assert.equal(initialHistoryBars("1D"), 400);
  assert.equal(historyPageBars("1D"), 400);
});

test("current price marker follows the active candle body, not the latest tick", () => {
  // A downtick that remains above the candle open is still bullish.
  assert.equal(currentPriceMarkerIsUp(101, 100), true);
  // An uptick that remains below the candle open is still bearish.
  assert.equal(currentPriceMarkerIsUp(99, 100), false);
  assert.equal(currentPriceMarkerIsUp(100, 100), true);
  assert.equal(currentPriceMarkerIsUp(100, undefined), true);
});

test("whitespace replacement does not auto-shift a user-panned viewport", () => {
  assert.equal(
    timeScaleOptions("dark", "15m").allowShiftVisibleRangeOnWhitespaceReplacement,
    false,
  );
});

test("runtime time-scale updates cannot perform an untracked viewport write", () => {
  const runtime = timeScaleRuntimeOptions("light", "UTC");

  assert.equal("barSpacing" in runtime, false);
  assert.equal("rightOffset" in runtime, false);
  assert.equal("minBarSpacing" in runtime, false);
  assert.equal(runtime.allowShiftVisibleRangeOnWhitespaceReplacement, false);
  assert.equal(runtime.minimumHeight, 28);
});

test("all price axes and the time axis explicitly use native adaptive tick density", () => {
  assert.equal(PRICE_SCALE_TICK_MARK_DENSITY, 3);
  assert.equal(mainPriceScaleOptions("dark").tickMarkDensity, PRICE_SCALE_TICK_MARK_DENSITY);
  assert.equal(panePriceScaleOptions("dark").tickMarkDensity, PRICE_SCALE_TICK_MARK_DENSITY);
  assert.equal(timeScaleRuntimeOptions("dark").uniformDistribution, false);
  assert.equal(timeScaleRuntimeOptions("dark").tickMarkMaxCharacterLength, 5);
  assert.equal(timeScaleRuntimeOptions("dark").minimumHeight, 0);
});

test("base grid uses visible dotted lines in both themes", () => {
  const light = gridOptions("light", true);
  const dark = gridOptions("dark", true);

  assert.equal(light.vertLines?.style, 4);
  assert.equal(light.horzLines?.style, 4);
  assert.equal(dark.vertLines?.style, 4);
  assert.equal(dark.horzLines?.style, 4);

  // Horizontal light grid stays #d5d5d5 for nativePriceAxis fillRect; vertical
  // light grid compensates Lightweight Charts' 50% strokeInPixel row smear so
  // both axes render with matching luminance (~rgb(211,211,211)). Dark theme uses
  // TradingView's neutral #f2f2f2 tint tuned for strokeInPixel rendering.
  assert.equal(light.vertLines?.color, "rgba(34,34,34,0.40)");
  assert.equal(light.horzLines?.color, "#d5d5d5");
  assert.equal(dark.vertLines?.color, "rgba(242,242,242,0.20)");
  assert.equal(dark.horzLines?.color, "rgba(242,242,242,0.20)");

  // Hiding the grid must still blank it rather than draw it faintly.
  assert.equal(gridOptions("light", false).vertLines?.color, "rgba(0,0,0,0)");
  assert.equal(gridOptions("dark", false).horzLines?.color, "rgba(0,0,0,0)");
});

test("crosshair stays dashed and visibly stronger than the dotted grid", () => {
  const crosshair = crosshairOptions("light");
  const grid = gridOptions("light", true);

  // 3 = LargeDashed ([6w, 6w]): TradingView's crosshair dash measures 5px ink /
  // 6px gap. The library's plain Dashed is [2w, 2w] and reads as a dotted line.
  assert.equal(crosshair.vertLine.style, 3);
  assert.equal(crosshair.horzLine.style, 3);
  assert.notEqual(crosshair.vertLine.color, grid.vertLines?.color);
});

test("runtime volume format uses the shared volume formatter", () => {
  assert.deepEqual(
    indicatorSeriesPriceFormatOptions({
      key: "volume",
      color: "#fff",
      data: [],
      type: "histogram",
      valueFormat: "volume",
    }),
    { priceFormat: { type: "volume" } },
  );
});

test("volume autoscale keeps typical bars at the common visual fraction", () => {
  const points = [40, 45, 50, 50, 55, 60, 120].map((value) => ({ value }));
  const ceiling = volumeScaleCeiling(points);
  assert.equal(ceiling, 50 / VOLUME_TYPICAL_BAR_FRACTION);
  assert.deepEqual(
    volumeAutoscaleInfo(
      { priceRange: { minValue: 6, maxValue: 120 } },
      ceiling,
    ),
    { priceRange: { minValue: 0, maxValue: 200 } },
  );
});

test("volume autoscale preserves real spikes above common headroom", () => {
  const ceiling = volumeScaleCeiling([10, 10, 10, 10, 60].map((value) => ({ value })));
  assert.deepEqual(
    volumeAutoscaleInfo(
      { priceRange: { minValue: 0, maxValue: 60 }, margins: { above: 2, below: 1 } },
      ceiling,
    ),
    { priceRange: { minValue: 0, maxValue: 60 }, margins: { above: 2, below: 1 } },
  );
});
