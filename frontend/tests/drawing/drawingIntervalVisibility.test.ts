import assert from "node:assert/strict";
import { test } from "node:test";

import type { Drawing, Timeframe } from "../../src/types";
import { TIMEFRAMES } from "../../src/types/market";
import {
  intervalVisibilityForPreset,
  isDrawingVisibleAtTimeframe,
  matchesDrawingIntervalPreset,
  normalizeDrawingIntervalVisibility,
  toggleDrawingInterval,
} from "../../src/components/chart/drawing/visibility/drawingIntervalVisibility";

/**
 * Catalog intervals at or above `start`, in catalog order.
 *
 * Derived from `TIMEFRAMES` so the preset assertions below track catalog
 * additions instead of rotting behind a hand-kept array. `deepEqual` still
 * compares the whole list, so an unexpected add or drop fails the test.
 */
const intervalsAtOrAbove = (start: Timeframe): string[] => {
  const index = TIMEFRAMES.indexOf(start);
  return index < 0 ? [] : TIMEFRAMES.slice(index);
};

/** Catalog intervals at or below `start`, in catalog order. */
const intervalsAtOrBelow = (start: Timeframe): string[] => {
  const index = TIMEFRAMES.indexOf(start);
  return index < 0 ? [] : TIMEFRAMES.slice(0, index + 1);
};

const drawing = (intervalVisibility?: Drawing["intervalVisibility"]): Drawing => ({
  id: "visibility",
  tool: "trendline",
  color: "#2962ff",
  lineWidth: 1.5,
  points: [{ time: 1, price: 2 }, { time: 3, price: 4 }],
  intervalVisibility,
});

test("historical drawings remain visible on every interval by default", () => {
  assert.equal(isDrawingVisibleAtTimeframe(drawing(), "1m"), true);
  assert.equal(isDrawingVisibleAtTimeframe(drawing(), "1M"), true);
  assert.equal(isDrawingVisibleAtTimeframe({ ...drawing(), visible: false }, "15m"), false);
});

test("quick presets resolve current, above, below, and all intervals", () => {
  assert.equal(intervalVisibilityForPreset("all", "15m"), undefined);
  assert.deepEqual(intervalVisibilityForPreset("current", "15m"), {
    timeframes: ["15m"],
  });

  // Multi-month widths (3M/6M/12M) are first-class catalog entries, so a preset
  // that enumerates the catalog includes them on purpose: a drawing made on the
  // 1H chart has to stay visible after the user switches to the 3M chart,
  // instead of vanishing. Excluding them would be the worse behaviour, so this
  // test asserts their inclusion rather than tolerating it.
  const aboveValue = intervalVisibilityForPreset("current-and-above", "1H");
  assert.deepEqual(aboveValue, { timeframes: intervalsAtOrAbove("1H") });
  assert.deepEqual(
    aboveValue?.timeframes.slice(-3),
    ["3M", "6M", "12M"],
    "the multi-month widths must be included, not silently dropped",
  );
  assert.ok(aboveValue?.timeframes.includes("1H"), "the anchor interval is included");

  // 2m and 10m are no longer catalog entries, so presets (which enumerate the
  // catalog) do not add them; users can still include them through an explicit
  // interval selection or a minutes band.
  const belowValue = intervalVisibilityForPreset("current-and-below", "1H");
  assert.deepEqual(belowValue, { timeframes: intervalsAtOrBelow("1H") });
  assert.equal(
    belowValue?.timeframes.includes("3M"),
    false,
    "widths above the anchor must stay out of a current-and-below preset",
  );
});

test("manual interval toggles support disjoint selections and collapse all to default", () => {
  let visibility = intervalVisibilityForPreset("current", "15m");
  visibility = toggleDrawingInterval(visibility, "1D");
  assert.deepEqual(visibility, { timeframes: ["15m", "1D"] });
  assert.equal(isDrawingVisibleAtTimeframe(drawing(visibility), "15m"), true);
  assert.equal(isDrawingVisibleAtTimeframe(drawing(visibility), "1H"), false);

  const allButOne = toggleDrawingInterval(undefined, "1m");
  assert.equal(toggleDrawingInterval(allButOne, "1m"), undefined);
});

test("boundary normalization orders, deduplicates, and drops unknown intervals", () => {
  const normalized = normalizeDrawingIntervalVisibility({
    timeframes: ["1D", "15m", "15m", "future"],
  });
  assert.deepEqual(normalized, { timeframes: ["15m", "1D"] });
  assert.equal(matchesDrawingIntervalPreset(normalized, "current", "15m"), false);
  assert.equal(matchesDrawingIntervalPreset({ timeframes: ["15m"] }, "current", "15m"), true);
});
