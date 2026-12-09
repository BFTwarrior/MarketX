import test from "node:test";
import assert from "node:assert/strict";
import { didLongPressMoveTooFar, isChartValueTooltipCursor } from "../../src/components/chart/chartValueTooltipModel";

test("long press movement within tolerance is retained", () => {
  assert.equal(didLongPressMoveTooFar({ x: 20, y: 30 }, { x: 25, y: 34 }), false);
});

test("long press movement beyond tolerance cancels", () => {
  assert.equal(didLongPressMoveTooFar({ x: 20, y: 30 }, { x: 29, y: 30 }), true);
});

test("long press works in the default crosshair and other inspection cursors, not drawing modes", () => {
  for (const tool of ["crosshair", "dotCursor", "cursor"]) assert.equal(isChartValueTooltipCursor(tool), true);
  for (const tool of ["highlighter", "eraser", "trendline"]) assert.equal(isChartValueTooltipCursor(tool), false);
});