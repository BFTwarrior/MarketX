import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

function source(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

const featureFlags = source("src/config/featureFlags.ts");
const chartArea = source("src/components/chart/ChartArea.tsx");
const layoutWorkspace = source("src/components/chart/ChartLayoutWorkspace.tsx");
const paneHud = source("src/components/chart/ChartPaneHud.tsx");
const settingsDialog = source("src/components/chart/settings/ChartSettingsTabContent.tsx");
const priceChart = source("src/components/chart/PriceChart.tsx");
const indicatorLegend = source("src/components/chart/IndicatorLegend.tsx");

// Regression cover for the user-reported "delete in the indicator legend does
// nothing": the quick buy/sell HUD row used to sit above the legend with
// `pointer-events-auto` across the full chart width, so every legend action
// click landed on that row. The buttons stay implemented but hidden until the
// standalone order module ships.

test("quick buy/sell HUD buttons are hidden behind the disabled feature flag", () => {
  assert.match(featureFlags, /CHART_TRADE_BUTTONS_ENABLED = false/);
  for (const chart of [chartArea, layoutWorkspace]) {
    assert.match(chart, /buySellButtonsVisible=\{CHART_TRADE_BUTTONS_ENABLED &&/);
  }
  // While the flag is off the settings toggles would be dead controls.
  assert.match(
    settingsDialog,
    /CHART_TRADE_BUTTONS_ENABLED && <SettingsCheckbox label="买\/卖按钮" checked=\{draft\.status\.buySellButtonsVisible/,
  );
  assert.match(
    settingsDialog,
    /CHART_TRADE_BUTTONS_ENABLED && <SettingsCheckbox label="买\/卖按钮" checked=\{draft\.trading\.buySellButtonsVisible/,
  );
});

test("the trade row never intercepts chart clicks outside its two buttons", () => {
  assert.match(paneHud, /data-testid="chart-trade-buttons"[\s\S]{0,240}pointer-events-none/);
  assert.equal(paneHud.match(/pointer-events-auto flex h-\[34px\]/g)?.length, 2);
});

test("the indicator legend moves below the trade row when the flag is re-enabled", () => {
  assert.match(priceChart, /const tradeButtonsVisible =\s*CHART_TRADE_BUTTONS_ENABLED/);
  assert.match(priceChart, /tradeButtonsVisible \? "top-\[74px\]" : "top-8"/);
});

test("legend action controls bind removal without leaking to the chart surface", () => {
  assert.match(indicatorLegend, /onClick=\{\(\) => onRemove\(indicator\.id\)\}/);
  assert.match(indicatorLegend, /event\.preventDefault\(\)/);
  assert.match(indicatorLegend, /event\.stopPropagation\(\)/);
});
