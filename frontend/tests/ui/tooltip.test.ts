import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeTooltipPosition } from "../../src/components/ui/tooltipPosition";

test("computeTooltipPosition aligns bottom, right, left and clamps to viewport margins", () => {
  const viewport = { width: 1280, height: 720 };

  const bottom = computeTooltipPosition(
    { left: 480, right: 540, top: 0, bottom: 38, width: 60, height: 38 },
    { width: 80, height: 24 },
    "bottom",
    viewport,
  );
  assert.deepEqual(bottom, { left: 470, top: 42 });

  const right = computeTooltipPosition(
    { left: 0, right: 52, top: 100, bottom: 138, width: 52, height: 38 },
    { width: 90, height: 24 },
    "right",
    viewport,
  );
  assert.deepEqual(right, { left: 56, top: 107 });

  const left = computeTooltipPosition(
    { left: 1235, right: 1280, top: 100, bottom: 144, width: 45, height: 44 },
    { width: 90, height: 24 },
    "left",
    viewport,
  );
  assert.deepEqual(left, { left: 1141, top: 110 });

  const clampedRightEdge = computeTooltipPosition(
    { left: 1240, right: 1278, top: 0, bottom: 38, width: 38, height: 38 },
    { width: 120, height: 24 },
    "bottom",
    viewport,
  );
  assert.deepEqual(clampedRightEdge, { left: 1152, top: 42 });
});

test("toolbar and rail buttons wire shared TradingView dark hover tooltips without duplicate native titles", () => {
  const tooltip = readFileSync("src/components/ui/Tooltip.tsx", "utf8");
  const toolbarButton = readFileSync("src/components/toolbar/ToolbarButton.tsx", "utf8");
  const drawingRail = readFileSync("src/components/toolbar/DrawingRailControl.tsx", "utf8");
  const rightRail = readFileSync("src/components/layout/RightToolRail.tsx", "utf8");
  const indicatorMenu = readFileSync("src/components/toolbar/IndicatorMenu.tsx", "utf8");
  const topToolbar = readFileSync("src/components/toolbar/TopToolbarChartControls.tsx", "utf8");
  const symbolSearch = readFileSync("src/components/toolbar/SymbolSearch.tsx", "utf8");
  const css = readFileSync("src/app/globals.css", "utf8");

  assert.match(tooltip, /data-tv-tooltip/);
  assert.match(tooltip, /bg-\[#303030\]/);
  assert.match(tooltip, /bg-\[#646464\]/);
  assert.match(css, /\[data-tv-tooltip\]/);

  assert.match(toolbarButton, /useHoverTooltip/);
  assert.match(toolbarButton, /title=\{(?:rest\.disabled \|\| )?tooltipOpen \? undefined : title\}/);
  assert.match(drawingRail, /placement:\s*"right"/);
  assert.match(drawingRail, /title=\{open \? undefined : \(title \?\? label\)\}/);
  assert.match(rightRail, /placement:\s*"left"/);
  assert.match(rightRail, /title=\{tooltipOpen \? undefined : title\}/);
  assert.match(indicatorMenu, /title=\{t\("indicatorMenu\.title"\)\}/);
  assert.match(topToolbar, /shortcut="Alt \+ A"/);
  assert.match(topToolbar, /title=\{t\("toolbar\.replay"\)\}/);
  assert.match(symbolSearch, /useHoverTooltip/);
});
