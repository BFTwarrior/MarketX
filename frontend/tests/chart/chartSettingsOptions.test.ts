import assert from "node:assert/strict";
import test from "node:test";
import {
  applyChartSettingsToChart,
  buildChartSettingsOptions,
} from "../../src/components/chart/settings/chartSettingsOptions";
import {
  DEFAULT_CHART_SETTINGS,
  migrateGridCrosshairStyles,
  sanitizeChartSettings,
  type ChartSettings,
} from "../../src/store/chartSettingsModel";

const settings: ChartSettings = sanitizeChartSettings({
  ...DEFAULT_CHART_SETTINGS,
  symbol: { upColor: "#123456", downColor: "#abcdef" },
  scales: { ...DEFAULT_CHART_SETTINGS.scales, mode: "log" },
  appearance: {
    ...DEFAULT_CHART_SETTINGS.appearance,
    vertGridVisible: false,
    vertGridColor: "#102030",
    horzGridVisible: true,
    horzGridColor: "#405060",
  },
});

test("buildChartSettingsOptions maps only supported settings to chart and candle options", () => {
  const options = buildChartSettingsOptions(settings);
  assert.equal(options.chart.grid?.vertLines?.visible, false);
  assert.equal(options.chart.grid?.vertLines?.color, "rgba(16, 32, 48, 1)");
  assert.equal(options.chart.grid?.horzLines?.visible, true);
  assert.equal(options.chart.grid?.horzLines?.color, "rgba(64, 80, 96, 1)");
  assert.equal(options.chart.rightPriceScale?.mode, 1);
  assert.deepEqual(options.candles, {
    upColor: "#123456",
    downColor: "#abcdef",
    borderVisible: settings.symbol.borderVisible,
    borderUpColor: settings.symbol.border.up,
    borderDownColor: settings.symbol.border.down,
    wickVisible: settings.symbol.wickVisible,
    wickUpColor: settings.symbol.wick.up,
    wickDownColor: settings.symbol.wick.down,
  });
});

test("base-100 and price-only scaling map to Lightweight Charts options", () => {
  const customized = sanitizeChartSettings({
    ...DEFAULT_CHART_SETTINGS,
    scales: { ...DEFAULT_CHART_SETTINGS.scales, mode: "base100", scalePriceOnly: true },
  });
  const options = buildChartSettingsOptions(customized).chart;
  assert.equal(options.rightPriceScale?.mode, 3);
  assert.deepEqual((options.handleScale as { axisPressedMouseMove?: unknown }).axisPressedMouseMove, { price: true, time: false });
});

test("price-axis inversion and line visibility are persistent chart options", () => {
  const customized = sanitizeChartSettings({
    ...DEFAULT_CHART_SETTINGS,
    scales: {
      ...DEFAULT_CHART_SETTINGS.scales,
      scaleInverted: true,
      axisBorderVisible: false,
      axisTicksVisible: false,
    },
  });
  const options = buildChartSettingsOptions(customized).chart.rightPriceScale;
  assert.equal(options?.invertScale, true);
  assert.equal(options?.borderVisible, false);
  assert.equal(options?.ticksVisible, false);
});

test("price-axis label visibility and placement configure exactly one native scale", () => {
  const hidden = sanitizeChartSettings({
    ...DEFAULT_CHART_SETTINGS,
    scales: { ...DEFAULT_CHART_SETTINGS.scales, priceLabelsVisible: false },
  });
  const hiddenScales = buildChartSettingsOptions(hidden, "light").chart;
  assert.equal(hiddenScales.leftPriceScale?.visible, false);
  assert.equal(hiddenScales.rightPriceScale?.visible, false);

  const left = sanitizeChartSettings({
    ...DEFAULT_CHART_SETTINGS,
    scales: { ...DEFAULT_CHART_SETTINGS.scales, axisPosition: "left", priceLabelsVisible: true },
  });
  const leftScales = buildChartSettingsOptions(left, "light").chart;
  assert.equal(leftScales.leftPriceScale?.visible, true);
  assert.equal(leftScales.rightPriceScale?.visible, false);
  assert.equal(leftScales.defaultVisiblePriceScaleId, "left");
});

test("default grid is a visible dotted line and stays theme aware", () => {
  const light = buildChartSettingsOptions(DEFAULT_CHART_SETTINGS, "light").chart.grid;
  const dark = buildChartSettingsOptions(DEFAULT_CHART_SETTINGS, "dark").chart.grid;

  assert.equal(light?.vertLines?.style, 4);
  assert.equal(light?.horzLines?.style, 4);
  // Light vertical grid uses Lightweight Charts SparseDotted (smeared 50% by
  // strokeInPixel), while horzLines feeds nativePriceAxis fillRect (#d5d5d5).
  assert.equal(light?.vertLines?.color, "rgba(34, 34, 34, 0.4)");
  assert.equal(light?.horzLines?.color, "rgba(213, 213, 213, 1)");
  assert.equal(dark?.vertLines?.color, "rgba(242, 242, 242, 0.2)");
  assert.equal(dark?.horzLines?.color, "rgba(242, 242, 242, 0.2)");
  assert.equal(buildChartSettingsOptions(DEFAULT_CHART_SETTINGS, "dark").chart.timeScale?.tickMarkMaxCharacterLength, 5);

  // TradingView's dotted grid measures RGB 179 on white (dL ~76). The previous
  // 0.10 alpha composited to RGB 238 (dL 8) and was reported as no visible grid,
  // so keep both themes above the near-invisible floor.
  const alphaOf = (color: string | undefined) =>
    Number(/rgba\([^)]*,\s*([\d.]+)\s*\)/.exec(color ?? "")?.[1] ?? "1");
  assert.ok(alphaOf(light?.vertLines?.color) >= 0.4, "light grid must stay visible");
  assert.ok(alphaOf(dark?.vertLines?.color) >= 0.18, "dark grid must stay visible");

  assert.equal((buildChartSettingsOptions(DEFAULT_CHART_SETTINGS, "dark").chart.layout?.background as { color?: string })?.color, "#000000");
});

test("default crosshair is dashed and remains independent from the dotted background grid", () => {
  const options = buildChartSettingsOptions(DEFAULT_CHART_SETTINGS).chart;

  assert.equal(options.grid?.vertLines?.style, 4);
  assert.equal(options.grid?.horzLines?.style, 4);
  // 3 = LargeDashed: the crosshair uses TradingView's long dash (5px / 6px),
  // not the grid's dotted pattern, and not the library's 2px Dashed speckle.
  assert.equal(options.crosshair?.vertLine?.style, 3);
  assert.equal(options.crosshair?.horzLine?.style, 3);
});

test("an explicit crosshair style does not change the dotted background grid", () => {
  const customized = sanitizeChartSettings({
    ...DEFAULT_CHART_SETTINGS,
    appearance: { ...DEFAULT_CHART_SETTINGS.appearance, crosshairStyle: "solid" },
  });
  const options = buildChartSettingsOptions(customized).chart;

  assert.equal(options.crosshair?.vertLine?.style, 0);
  assert.equal(options.crosshair?.horzLine?.style, 0);
  assert.equal(options.grid?.vertLines?.style, 4);
  assert.equal(options.grid?.horzLines?.style, 4);
});

test("custom grid styles, colors, opacity, and visibility stay independent", () => {
  const customized = sanitizeChartSettings({
    ...DEFAULT_CHART_SETTINGS,
    appearance: {
      ...DEFAULT_CHART_SETTINGS.appearance,
      vertGridVisible: false,
      vertGridColor: "#102030",
      vertGridOpacity: 0.35,
      vertGridStyle: "dashed",
      horzGridVisible: true,
      horzGridColor: "#405060",
      horzGridOpacity: 0.6,
      horzGridStyle: "solid",
    },
  });
  const grid = buildChartSettingsOptions(customized, "dark").chart.grid;

  assert.equal(grid?.vertLines?.visible, false);
  assert.equal(grid?.vertLines?.style, 2);
  assert.equal(grid?.vertLines?.color, "rgba(16, 32, 48, 0.35)");
  assert.equal(grid?.horzLines?.visible, true);
  assert.equal(grid?.horzLines?.style, 0);
  assert.equal(grid?.horzLines?.color, "rgba(64, 80, 96, 0.6)");
  assert.equal(buildChartSettingsOptions(customized).chart.timeScale?.rightOffset, customized.appearance.marginRight);
  assert.equal(buildChartSettingsOptions(customized).chart.rightPriceScale?.entireTextOnly, customized.scales.noOverlapLabels);
});

test("saved settings migration changes only the grid and crosshair line styles", () => {
  const legacy = sanitizeChartSettings({
    ...DEFAULT_CHART_SETTINGS,
    appearance: {
      ...DEFAULT_CHART_SETTINGS.appearance,
      vertGridVisible: false,
      vertGridColor: "#123456",
      vertGridOpacity: 0.4,
      vertGridStyle: "dashed",
      horzGridVisible: true,
      horzGridColor: "#654321",
      horzGridOpacity: 0.7,
      horzGridStyle: "solid",
      crosshairColor: "#abcdef",
      crosshairOpacity: 0.5,
      crosshairWidth: 3,
      crosshairStyle: "solid",
    },
  });
  const migrated = migrateGridCrosshairStyles(legacy);

  assert.equal(migrated.appearance.vertGridStyle, "dotted");
  assert.equal(migrated.appearance.horzGridStyle, "dotted");
  assert.equal(migrated.appearance.crosshairStyle, "dashed");
  assert.equal(migrated.appearance.vertGridVisible, false);
  assert.equal(migrated.appearance.vertGridColor, "#123456");
  assert.equal(migrated.appearance.vertGridOpacity, 0.4);
  assert.equal(migrated.appearance.horzGridVisible, true);
  assert.equal(migrated.appearance.horzGridColor, "#654321");
  assert.equal(migrated.appearance.horzGridOpacity, 0.7);
  assert.equal(migrated.appearance.crosshairColor, "#abcdef");
  assert.equal(migrated.appearance.crosshairOpacity, 0.5);
  assert.equal(migrated.appearance.crosshairWidth, 3);
  assert.deepEqual(migrated, {
    ...legacy,
    appearance: {
      ...legacy.appearance,
      vertGridStyle: "dotted",
      horzGridStyle: "dotted",
      crosshairStyle: "dashed",
    },
  });
});

test("applyChartSettingsToChart applies options to both live chart APIs", () => {
  const chartCalls: unknown[] = [];
  const candleCalls: unknown[] = [];
  const chart = { applyOptions: (value: unknown) => chartCalls.push(value) };
  const candleSeries = { applyOptions: (value: unknown) => candleCalls.push(value) };

  applyChartSettingsToChart(chart as never, candleSeries as never, settings);

  assert.equal(chartCalls.length, 1);
  assert.equal(candleCalls.length, 1);
  assert.deepEqual(chartCalls[0], buildChartSettingsOptions(settings).chart);
  assert.deepEqual(candleCalls[0], {
    ...buildChartSettingsOptions(settings).candles,
    priceLineVisible: settings.scales.currentPriceLineVisible,
  });
});
