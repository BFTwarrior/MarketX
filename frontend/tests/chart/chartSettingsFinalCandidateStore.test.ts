import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_CHART_SETTINGS,
  sanitizeChartSettings,
} from "../../src/store/chartSettingsModel";

test("defaults expose all TradingView setting sections", () => {
  assert.deepEqual(Object.keys(DEFAULT_CHART_SETTINGS), [
    "symbol",
    "status",
    "scales",
    "appearance",
    "trading",
    "alerts",
    "events",
  ]);
  assert.equal(DEFAULT_CHART_SETTINGS.symbol.body.up, "#089981");
  assert.equal(DEFAULT_CHART_SETTINGS.symbol.body.down, "#f23645");
});

test("migrates legacy upColor and downColor into body, border, and wick pairs", () => {
  const settings = sanitizeChartSettings({
    symbol: { upColor: "#123456", downColor: "#abcdef" },
  });

  assert.equal(settings.symbol.body.up, "#123456");
  assert.equal(settings.symbol.body.down, "#abcdef");
  assert.equal(settings.symbol.border.up, "#123456");
  assert.equal(settings.symbol.wick.down, "#abcdef");
  assert.equal(settings.symbol.upColor, "#123456");
  assert.equal(settings.symbol.downColor, "#abcdef");
});

test("rejects invalid enum and color values and clamps numeric ranges", () => {
  const settings = sanitizeChartSettings({
    symbol: {
      body: { up: "not-a-color", down: "#abcdef" },
      bodyVisible: "yes",
    },
    scales: {
      mode: "unsupported",
      precision: 99,
      lockedPriceToBarRatio: -10,
      timeZone: "Not/A_Timezone",
    },
    appearance: {
      textSize: 999,
    },
    status: { backgroundOpacity: 3 },
  });

  assert.equal(settings.symbol.body.up, "#089981");
  assert.equal(settings.symbol.bodyVisible, true);
  assert.equal(settings.scales.mode, "normal");
  assert.equal(settings.scales.precision, 15);
  assert.equal(settings.scales.lockedPriceToBarRatio, 0.01);
  assert.equal(settings.scales.timeZone, DEFAULT_CHART_SETTINGS.scales.timeZone);
  assert.equal(settings.appearance.textSize, 32);
  assert.equal(settings.status.backgroundOpacity, 1);
});

test("preserves valid extended settings", () => {
  const settings = sanitizeChartSettings({
    status: { titleMode: "full", volumeVisible: true, backgroundOpacity: 0.25 },
    scales: { timeZone: "America/New_York", axisPosition: "left", dateFormat: "iso", hoursFormat: "12", saveLeftChartEdge: true },
    trading: { instantTrading: true, executionSoundVolume: 0.75 },
    alerts: { alertVolumeEnabled: false },
    events: { dividendsVisible: false, futureEventsOnly: false, eventLineVisible: true, eventLineColor: "#112233" },
  });

  assert.equal(settings.status.titleMode, "full");
  assert.equal(settings.status.volumeVisible, true);
  assert.equal(settings.status.backgroundOpacity, 0.25);
  assert.equal(settings.scales.timeZone, "America/New_York");
  assert.equal(settings.scales.axisPosition, "left");
  assert.equal(settings.scales.dateFormat, "iso");
  assert.equal(settings.scales.hoursFormat, "12");
  assert.equal(settings.scales.saveLeftChartEdge, true);
  assert.equal(settings.trading.instantTrading, true);
  assert.equal(settings.trading.executionSoundVolume, 0.75);
  assert.equal(settings.alerts.alertVolumeEnabled, false);
  assert.equal(settings.events.dividendsVisible, false);
  assert.equal(settings.events.futureEventsOnly, false);
  assert.equal(settings.events.eventLineVisible, true);
  assert.equal(settings.events.eventLineColor, "#112233");
});

test("uses clearer chart typography defaults without overwriting saved choices", () => {
  assert.equal(DEFAULT_CHART_SETTINGS.appearance.textSize, 12);
  assert.equal(DEFAULT_CHART_SETTINGS.appearance.textColor, "#b8c3d4");

  const saved = sanitizeChartSettings({
    appearance: { textSize: 12, textColor: "#9aa4b2" },
  });
  assert.equal(saved.appearance.textSize, 12);
  assert.equal(saved.appearance.textColor, "#9aa4b2");
});

test("covers TradingView coordinate display modes, colors, and precision choices", () => {
  const settings = sanitizeChartSettings({
    scales: {
      precision: "1/320",
      symbolCodeMode: "name",
      symbolCodeColors: { up: "#102030", down: "#405060" },
      highLowMode: "valueLine",
      highLowValueMode: "pricePercent",
      highLowColors: { up: "#112233", down: "#445566" },
      bidAskMode: "value",
      bidAskColors: { up: "#123456", down: "#654321" },
    },
  });

  assert.equal(settings.scales.precision, "1/320");
  assert.equal(settings.scales.symbolCodeMode, "name");
  assert.deepEqual(settings.scales.symbolCodeColors, { up: "#102030", down: "#405060" });
  assert.equal(settings.scales.highLowMode, "valueLine");
  assert.equal(settings.scales.highLowValueMode, "pricePercent");
  assert.equal(settings.scales.bidAskMode, "value");
  assert.deepEqual(settings.scales.bidAskColors, { up: "#123456", down: "#654321" });
});

test("maps the TradingView chart snapshot switch to legacy screenshot fields", () => {
  const settings = sanitizeChartSettings({
    trading: { chartSnapshotTradingVisible: false },
  });

  assert.equal(settings.trading.chartSnapshotTradingVisible, false);
  assert.equal(settings.trading.ordersOnScreenshotsVisible, true);
  assert.equal(settings.trading.executionsOnScreenshotsVisible, true);
  assert.equal(settings.trading.positionsOnScreenshotsVisible, true);
});
