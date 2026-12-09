import assert from "node:assert/strict";
import test from "node:test";
import {
  CHART_SETTINGS_TAB_IDS,
  DEFAULT_CHART_SETTINGS,
  sanitizeChartSettingsTab,
} from "../../src/store/chartSettingsModel";

const STANDARD_TABS = ["symbol", "status", "scales", "appearance", "trading", "alerts", "events"] as const;

test("settings navigation contains only the existing standard tabs in their existing order", () => {
  assert.deepEqual(CHART_SETTINGS_TAB_IDS, STANDARD_TABS);
  assert.equal(CHART_SETTINGS_TAB_IDS.includes("extension" as never), false);
});

test("removed or unknown active tabs safely fall back to the symbol tab", () => {
  assert.equal(sanitizeChartSettingsTab("extension"), "symbol");
  assert.equal(sanitizeChartSettingsTab("unknown"), "symbol");
  assert.equal(sanitizeChartSettingsTab(null), "symbol");
  for (const tab of STANDARD_TABS) assert.equal(sanitizeChartSettingsTab(tab), tab);
});

test("removing the extension panel leaves its underlying chart settings available", () => {
  assert.ok("sessionMode" in DEFAULT_CHART_SETTINGS.symbol);
  assert.ok("crosshairOpacity" in DEFAULT_CHART_SETTINGS.appearance);
  assert.ok("priceLabelsVisible" in DEFAULT_CHART_SETTINGS.scales);
});
