import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

function source(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

test("comparison entry is mounted on the left side of the top toolbar", () => {
  const toolbar = source("src/components/toolbar/TopToolbar.tsx");
  const chartControls = source("src/components/toolbar/TopToolbarChartControls.tsx");
  const symbol = chartControls.indexOf("<SymbolSearch />");
  const timeframe = chartControls.indexOf("<TimeframeSelector");
  const compare = chartControls.indexOf('data-toolbar-control="compare"');
  const chartStyle = chartControls.indexOf("<ChartStyleMenu />");
  const indicator = chartControls.indexOf("<IndicatorMenu />");
  assert.ok(
    symbol >= 0 &&
      compare > symbol &&
      timeframe > compare &&
      chartStyle > compare &&
      indicator > chartStyle,
  );
  assert.match(toolbar, /<TopToolbarChartControls\s*\/>/);
  assert.match(chartControls, /<ComparisonSearchDialog[\s\S]*?open=\{comparisonOpen\}/);
  assert.match(source("src/components/toolbar/ComparisonSearchDialog.tsx"), /565px[\s\S]*?840px[\s\S]*?rounded-\[20px\]/);
});

test("only left toolbar menus opt into the shared TradingView surface", () => {
  for (const path of [
    "src/components/toolbar/SymbolSearch.tsx",
    "src/components/toolbar/TimeframeSelector.tsx",
    "src/components/toolbar/ChartStyleMenu.tsx",
  ]) {
    assert.match(source(path), /panelClassName="tv-toolbar-menu/);
  }
  const toolbar = source("src/components/toolbar/TopToolbar.tsx");
  assert.match(
    source("src/components/toolbar/TopToolbarLayoutMenu.tsx"),
    /width=\{428\}[\s\S]*?panelClassName="tv-toolbar-menu"/,
  );
  assert.match(
    source("src/components/toolbar/TopToolbarTrailingControls.tsx"),
    /align="right"[\s\S]*?width=\{238\}(?![\s\S]{0,200}tv-toolbar-menu)/,
  );
  assert.match(
    source("src/components/ui/Dropdown.tsx"),
    /rounded-xl border border-terminal-border-strong bg-terminal-raised/,
  );
});

test("drawing menus use TV geometry and the rail owns one zoom control", () => {
  const drawing = source("src/components/toolbar/DrawingToolbar.tsx");
  assert.match(drawing, /w-\[244px\]/);
  assert.equal(
    drawing.match(/<DrawingZoomControls\s*\/>/g)?.length,
    1,
    "the drawing rail must mount exactly one zoom group",
  );
  assert.equal(
    source("src/components/toolbar/DrawingZoomControls.tsx")
      .match(/<DrawingRailButton/g)?.length,
    1,
    "TradingView exposes one zoom-in control on the drawing rail",
  );
  assert.match(
    drawing,
    /DRAWING_TOOLBAR_UTILITIES[\s\S]*?<DrawingZoomControls\s*\/>[\s\S]*?<DrawingRailSeparator\s*\/>/,
  );
  const globals = source("src/app/globals.css");
  assert.match(globals, /\.tv-toolbar-menu\s*\{[^}]*background: #fff;/);
  assert.match(globals, /\.drawing-tool-menu[\s\S]*?border-radius: 6px/);
  assert.match(globals, /\.drawing-tool-menu \[data-drawing-tool-id\][\s\S]*?min-height: 40px/);
});
