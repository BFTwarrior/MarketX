import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("layout menu icon and Chinese label agree with the actual persisted grid directions",()=>{
  const glyph=readFileSync("src/components/toolbar/LayoutPresetGlyph.tsx","utf8");
  const workspace=readFileSync("src/components/chart/ChartLayoutWorkspace.tsx","utf8");
  assert.match(glyph,/CHART_LAYOUT_DEFINITIONS/);
  assert.match(glyph,/chartLayoutGeometry\(preset\)/);
  assert.match(workspace,/preset === "two_horizontal" && "grid-cols-2 grid-rows-1"/);
  assert.match(workspace,/preset === "two_vertical" && "grid-cols-1 grid-rows-2"/);
});

test("active and inactive charts use the same status header instead of a floating miniature card",()=>{
  const area=readFileSync("src/components/chart/ChartArea.tsx","utf8");
  const workspace=readFileSync("src/components/chart/ChartLayoutWorkspace.tsx","utf8");
  assert.match(area,/<ChartPaneHud/);
  assert.match(workspace,/<ChartPaneHud/);
  assert.doesNotMatch(workspace,/backdrop-blur-sm/);
  assert.doesNotMatch(workspace,/rounded-lg border border-terminal-border bg-terminal-panel\/82/);
});

test("layout menu exposes five independently wired synchronization switches",()=>{
  const toolbar=readFileSync("src/components/toolbar/TopToolbarLayoutMenu.tsx","utf8");
  for (const key of ["symbol","timeframe","crosshair","time","dateRange"]) {
    assert.match(toolbar,new RegExp(`key: "${key}"`));
  }
  assert.match(toolbar,/role="switch"/);
  assert.match(toolbar,/setChartSyncOption\(\{ key, enabled: !chartSyncOptions\[key\] \}\)/);
  assert.match(toolbar,/disabled=\{chartLayoutPreset === "single"\}/);
});

test("multi-pane charts retain stable runtimes and use one shared footer host",()=>{
  const workspace=readFileSync("src/components/chart/ChartLayoutWorkspace.tsx","utf8");
  const area=readFileSync("src/components/chart/ChartArea.tsx","utf8");
  assert.match(workspace, /<ChartPaneRuntime[\s\S]{0,160}key=\{pane\.id\}/);
  assert.doesNotMatch(workspace, /ChartPreviewPane|data-active-chart-surface/);
  assert.match(workspace, /createPortal\(<ChartTimeToolbar[\s\S]*?timeToolbarHost\)/);
  assert.equal((workspace.match(/data-layout-time-toolbar/g)??[]).length,1);
  assert.match(area,/createPortal\(timeToolbar, timeToolbarHost\)/);
});

test("live-only short caches cannot suppress the initial history request in either pane path",()=>{
  const workspace=readFileSync("src/components/chart/ChartLayoutWorkspace.tsx","utf8");
  const active=readFileSync("src/hooks/useMarketData.ts","utf8");
  assert.match(workspace,/const historyLimit = initialHistoryBars\(pane.timeframe\)/);
  assert.match(workspace,/getCandles\(pane.symbol, pane.timeframe\).length < historyLimit/);
  assert.match(workspace,/if \(cached.length >= historyLimit\) return cached/);
  assert.doesNotMatch(workspace,/while\s*\([\s\S]{0,100}getCandles\(pane.symbol, pane.timeframe\).length === 0/);
  assert.match(active,/const hasCachedHistory = cached.length >= initialHistoryBars\(timeframe\)/);
});

test("preview and active axes share the browser display zone when no exchange zone is supplied",()=>{
  const toolbar=readFileSync("src/components/chart/ChartTimeToolbar.tsx","utf8");
  assert.match(toolbar,/setResolvedTimeZone\(activeTimeZone \?\? Intl.DateTimeFormat\(\).resolvedOptions\(\).timeZone\)/);
});
