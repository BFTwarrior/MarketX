import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_TIME_NAVIGATION_CATALOG,
  resolveTimeNavigationShortcutLocally,
  type TimeRangeShortcut,
} from "../../src/services/api/resources/timeNavigationApi";

/**
 * Regression coverage for BUG-007.
 *
 * Range shortcuts (the 1D/5D/1M/3M/6M/YTD/1Y/5Y/All row under the chart) must
 * only move the visible window. They used to also force a timeframe change -
 * picking "6 months" on the daily chart switched the series to 2H - which breaks
 * the fixed-daily-chart comparison workflow and can strand the range buttons
 * while the new series loads.
 *
 * TradingView keeps the timeframe on those buttons, so the resolution must not
 * carry a timeframe the toolbar is allowed to apply.
 */

/** 2026-11-18T00:00:00Z in Unix seconds, a stable anchor for window maths. */
const ANCHOR_TIME = Math.floor(Date.UTC(2026, 10, 18, 0, 0, 0) / 1000);

const ALL_SHORTCUTS: readonly TimeRangeShortcut[] = [
  "1D",
  "5D",
  "1M",
  "3M",
  "6M",
  "YTD",
  "1Y",
  "5Y",
  "All",
];

test("the 6M shortcut must not ask the chart to switch timeframe", () => {
  const resolution = resolveTimeNavigationShortcutLocally("6M", ANCHOR_TIME);

  assert.equal(
    resolution.timeframe,
    null,
    "choosing a 6-month window must keep the user's timeframe; it used to force 2H",
  );
});

test("every range shortcut keeps the chart timeframe untouched", () => {
  for (const shortcut of ALL_SHORTCUTS) {
    const resolution = resolveTimeNavigationShortcutLocally(
      shortcut,
      ANCHOR_TIME,
    );

    assert.equal(
      resolution.timeframe,
      null,
      `shortcut ${shortcut} must not request a timeframe change`,
    );
  }
});

test("a daily chart stays daily after the 6M shortcut", () => {
  const currentTimeframe = "1D";

  const resolution = resolveTimeNavigationShortcutLocally("6M", ANCHOR_TIME);
  const nextTimeframe = resolution.timeframe ?? currentTimeframe;

  assert.equal(
    nextTimeframe,
    "1D",
    "the daily timeframe must survive the 6M range shortcut",
  );
});

test("the shortcuts still move the visible window", () => {
  for (const shortcut of ALL_SHORTCUTS) {
    const resolution = resolveTimeNavigationShortcutLocally(
      shortcut,
      ANCHOR_TIME,
    );

    if (shortcut === "All") {
      assert.equal(resolution.mode, "all");
      continue;
    }

    assert.equal(resolution.mode, "range", `${shortcut} must remain a range`);
    assert.equal(
      resolution.to,
      ANCHOR_TIME,
      `${shortcut} must keep the anchor as the window end`,
    );
    assert.ok(
      typeof resolution.from === "number" &&
        resolution.from < ANCHOR_TIME,
      `${shortcut} must start before the anchor`,
    );
  }
});

test("the 6M window spans roughly six months", () => {
  const resolution = resolveTimeNavigationShortcutLocally("6M", ANCHOR_TIME);

  const days = (ANCHOR_TIME - (resolution.from as number)) / 86_400;

  assert.ok(
    days >= 180 && days <= 186,
    `a 6-month window should span about half a year, got ${days.toFixed(1)} days`,
  );
});

test("a catalog-suggested width is never forwarded as a switch request", () => {
  // The backend keeps shipping a suggested width per range. That value is
  // metadata only: resolving a shortcut must not hand it back as a timeframe the
  // toolbar could apply, otherwise picking "6 months" swaps the series again.
  const carryingAWidth = DEFAULT_TIME_NAVIGATION_CATALOG.shortcuts.filter(
    (shortcut) => shortcut.timeframe != null,
  );

  assert.ok(
    carryingAWidth.length > 0,
    "the catalog is expected to keep its suggested widths for backend parity",
  );

  for (const shortcut of carryingAWidth) {
    const resolution = resolveTimeNavigationShortcutLocally(
      shortcut.id,
      ANCHOR_TIME,
    );

    assert.equal(
      resolution.timeframe,
      null,
      `the catalog width for ${shortcut.id} must not reach the resolution`,
    );
  }
});
