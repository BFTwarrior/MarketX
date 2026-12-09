import assert from "node:assert/strict";
import test from "node:test";
import {
  applyChartSettingsToChart,
  buildChartSettingsOptions,
} from "../../src/components/chart/settings/chartSettingsOptions";
import {
  DEFAULT_CHART_SETTINGS,
  sanitizeChartSettings,
  type ChartSettings,
} from "../../src/store/chartSettingsModel";

function makeSettings(patch: unknown = {}): ChartSettings {
  return sanitizeChartSettings({
    ...DEFAULT_CHART_SETTINGS,
    ...(patch as Record<string, unknown>),
  });
}

test("maps background, grid, crosshair, scale mode, margins, and candle colors", () => {
  const settings = makeSettings({
    symbol: {
      bodyVisible: true,
      body: { up: "#123456", down: "#abcdef" },
      border: { up: "#234567", down: "#bcdef0" },
      wick: { up: "#345678", down: "#abcdef" },
      borderVisible: false,
      wickVisible: false,
    },
    scales: { mode: "log", axisPosition: "left", priceLabelsVisible: true },
    appearance: {
      backgroundStyle: "gradient",
      backgroundColor: "#101820",
      vertGridVisible: false,
      vertGridColor: "#102030",
      horzGridVisible: true,
      horzGridColor: "#405060",
      crosshairVisible: false,
      crosshairColor: "#506070",
      marginTop: 12,
      marginBottom: 7,
    },
  });
  const options = buildChartSettingsOptions(settings);

  assert.equal(options.chart.grid?.vertLines?.visible, false);
  assert.equal(options.chart.grid?.vertLines?.color, "rgba(16, 32, 48, 1)");
  assert.equal(options.chart.grid?.horzLines?.visible, true);
  assert.equal(options.chart.grid?.horzLines?.color, "rgba(64, 80, 96, 1)");
  assert.equal(options.chart.crosshair?.mode, 2);
  assert.equal(options.chart.leftPriceScale?.mode, 1);
  assert.equal(options.chart.leftPriceScale?.visible, true);
  assert.equal(options.chart.leftPriceScale?.minimumWidth, 74);
  const lightOptions = buildChartSettingsOptions(settings, "light");
  assert.equal(lightOptions.chart.leftPriceScale?.minimumWidth, 72);
  // Dark-theme price and time axes share the chart layout's neutral ink.
  assert.equal(options.chart.leftPriceScale?.textColor, "#f2f2f2");
  assert.equal(options.chart.rightPriceScale?.visible, false);
  assert.deepEqual(options.chart.layout?.background, {
    type: "gradient",
    color: "#101820",
    color2: "#101820",
  });
  assert.deepEqual(options.candles, {
    upColor: "#123456",
    downColor: "#abcdef",
    borderVisible: false,
    borderUpColor: "#234567",
    borderDownColor: "#bcdef0",
    wickVisible: false,
    wickUpColor: "#345678",
    wickDownColor: "#abcdef",
  });
});

test("hides candle bodies when the body visibility toggle is off", () => {
  const settings = makeSettings({ symbol: { bodyVisible: false } });
  const options = buildChartSettingsOptions(settings);
  assert.equal(options.candles.upColor, "rgba(0, 0, 0, 0)");
  assert.equal(options.candles.downColor, "rgba(0, 0, 0, 0)");
});

test("applies options to both live chart APIs", () => {
  const settings = makeSettings();
  const chartCalls: unknown[] = [];
  const candleCalls: unknown[] = [];
  const chart = { applyOptions: (value: unknown) => chartCalls.push(value) };
  const candleSeries = { applyOptions: (value: unknown) => candleCalls.push(value) };

  applyChartSettingsToChart(chart as never, candleSeries as never, settings);

  assert.deepEqual(chartCalls, [buildChartSettingsOptions(settings).chart]);
  assert.deepEqual(candleCalls, [{
    ...buildChartSettingsOptions(settings).candles,
    priceLineVisible: settings.scales.currentPriceLineVisible,
  }]);
});
