import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

import {
  RIGHT_PANEL_WIDTH,
  alertPanelWidthBounds,
  clampAlertPanelWidth,
  clampPanelSize,
  clampRightPanelWidth,
  resolveAlertPanelWidth,
  rightPanelWidthBounds,
} from "../../src/services/rightPanelWidth";

const RAW_ROOT = path.resolve(__dirname, "../..");
const FRONTEND_ROOT = path.basename(RAW_ROOT).startsWith(".test-build")
  ? path.dirname(RAW_ROOT)
  : RAW_ROOT;

test("right sidebar width bounds depend on the active tab", () => {
  assert.deepEqual(rightPanelWidthBounds("pine"), { min: 420, max: 1120 });
  for (const tab of ["watchlist", "objects", "data"] as const) {
    assert.deepEqual(rightPanelWidthBounds(tab), { min: 220, max: 460 });
  }
  assert.equal(RIGHT_PANEL_WIDTH.pineMin, 420);
  assert.equal(RIGHT_PANEL_WIDTH.pineMax, 1120);
});

test("panel writes clamp the right sidebar for the active tab", () => {
  // Equivalent to setPanelAtom("right", …) with each active tab.
  assert.equal(clampPanelSize("right", 100, "pine"), 420);
  assert.equal(clampPanelSize("right", 1400, "pine"), 1120);
  assert.equal(clampPanelSize("right", 900, "watchlist"), 460);
  assert.equal(clampPanelSize("right", 100, "watchlist"), 220);
  assert.equal(clampPanelSize("right", 300, "watchlist"), 300);
  assert.equal(clampPanelSize("right", 300, "objects"), 300);
  // Only the right panel is tab-scoped.
  assert.equal(clampPanelSize("bottom", 900, "pine"), 900);
  assert.equal(clampPanelSize("left", 10, "pine"), 10);
});

test("hydrated right widths are re-clamped for the restored tab", () => {
  // Equivalent to normalizeUISettings({ rightPanelTab: "pine", panels: { right: 220 } }).
  assert.equal(clampRightPanelWidth(220, "pine"), 420);
  assert.equal(clampRightPanelWidth(1400, "pine"), 1120);
  assert.equal(clampRightPanelWidth(220, "watchlist"), 220);
  assert.equal(clampRightPanelWidth(900, "watchlist"), 460);
});

test("the alerts column uses sidebar bounds, never the Pine editor bounds", () => {
  assert.deepEqual(alertPanelWidthBounds(), { min: 220, max: 460 });
  assert.equal(clampAlertPanelWidth(100), 220);
  assert.equal(clampAlertPanelWidth(900), 460);
  assert.equal(clampAlertPanelWidth(302), 302);
});

test("the alerts column ignores the half-screen Pine width carried in panels.right", () => {
  // Regression: the alerts panel rendered 926px (922 Pine default + 4px
  // divider) at a 1920x1080 viewport and its divider could not shrink the
  // column, because writes were clamped to the 420px Pine minimum.
  const pineWidth = Math.round(1920 * 0.48);
  assert.equal(pineWidth, 922);

  for (const tab of ["watchlist", "objects", "data"] as const) {
    assert.equal(resolveAlertPanelWidth(pineWidth, tab), 460);
  }

  // Pine active: fall back to TradingView's measured 302px sidebar column.
  assert.equal(resolveAlertPanelWidth(pineWidth, "pine"), 302);
  // A remembered sidebar width wins over the default but keeps sidebar bounds.
  assert.equal(resolveAlertPanelWidth(pineWidth, "pine", 340), 340);
  assert.equal(resolveAlertPanelWidth(pineWidth, "pine", 900), 460);
  assert.equal(resolveAlertPanelWidth(pineWidth, "pine", 100), 220);
});

test("the alerts column stays within TradingView-like bounds for chart space", () => {
  // Target: a 300-320px default leaves a usable chart on a 1920px viewport.
  const alertWidth = resolveAlertPanelWidth(922, "pine");
  assert.ok(
    alertWidth >= 300 && alertWidth <= 320,
    `alerts default should be ~300-320px, got ${alertWidth}`,
  );
  // The chart keeps the bulk of the viewport at 1920px.
  assert.ok(1920 - alertWidth - 4 - 52 - 45 > 1400);
});

test("the alerts column renders a real resizer wired to the alerts width slot", () => {
  const layout = fs.readFileSync(
    path.join(FRONTEND_ROOT, "src/components/layout/TerminalLayout.tsx"),
    "utf8",
  );

  // The alerts branch must be resizable — it used to render a dead spacer, so
  // dragging the divider could never narrow the 926px column.
  const alertsBranch = layout.slice(
    layout.indexOf("{alertsOpen ? ("),
    layout.indexOf(") : rightOpen ? ("),
  );
  assert.match(alertsBranch, /<Resizer/);
  assert.match(alertsBranch, /onChange=\{\(v\) => setAlertPanelWidth\(v\)\}/);
  assert.match(alertsBranch, /style=\{\{ width: alertWidth \}\}/);

  // The alerts column must not read the tab-clamped Pine width.
  assert.doesNotMatch(alertsBranch, /style=\{\{ width: rightWidth \}\}/);
  assert.match(layout, /resolveAlertPanelWidth\(\s*panels\.right,\s*rightPanelTab,/);
});
