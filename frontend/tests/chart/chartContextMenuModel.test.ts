import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { CHART_MENU_GROUPS, CHART_MENU_METRICS, CHART_MENU_SHORTCUTS, hitChartCandle } from "../../src/components/chart/chartContextMenuModel";
test("chart menu follows the observed TradingView action order and separators", () => {
  assert.deepEqual(CHART_MENU_GROUPS.map(group=>[...group]), [["reset"],["copy","paste"],["alert","sell","buy","order"],["lockTime"],["table","objects","templates"],["settings"]]);
  assert.deepEqual(CHART_MENU_METRICS, {width:358,fontSize:14,rowHeight:32,separatorHeight:13,radius:6});
  assert.equal(CHART_MENU_SHORTCUTS.reset,"Alt + R");
  assert.equal(CHART_MENU_SHORTCUTS.sell, "Alt + Shift + S");
});

test("plot context menu starts with actions rather than a drag header", () => {
  const source = readFileSync("src/components/chart/ChartContextMenu.tsx", "utf8");
  assert.match(source, /showDragHandle=\{false\}/);
});

test("candle geometry distinguishes a wick hit from chart whitespace", () => {
  const bar = { x: 100, highY: 50, lowY: 110, barSpacing: 8 };
  assert.equal(hitChartCandle({ x: 100, y: 50 }, bar), true);
  assert.equal(hitChartCandle({ x: 109, y: 80 }, bar), false);
  assert.equal(hitChartCandle({ x: 100, y: 140 }, bar), false);
  assert.equal(hitChartCandle({ x: NaN, y: 80 }, bar), false);
});

test("right-click candle lookup uses the real left-axis width, not a hidden axis minimum", () => {
  const source = readFileSync("src/components/chart/runtime/useChartContextMenus.ts", "utf8");
  const plotXAssignment = source.match(/const plotX = ([^;]+);/)?.[1];
  assert.equal(plotXAssignment, 'localX - chartPriceScaleRawWidth(chart, "left")');
});
