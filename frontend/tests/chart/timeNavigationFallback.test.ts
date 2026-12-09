import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_TIME_NAVIGATION_CATALOG,
  resolveTimeNavigationShortcutLocally,
} from "../../src/services/api/resources/timeNavigationApi";

test("local time-navigation fallback exposes the TradingView range shortcuts", () => {
  assert.deepEqual(DEFAULT_TIME_NAVIGATION_CATALOG.shortcuts.map(({ id }) => id), [
    "1D", "5D", "1M", "3M", "6M", "YTD", "1Y", "5Y", "All",
  ]);
  assert.equal(DEFAULT_TIME_NAVIGATION_CATALOG.shortcuts.find(({ id }) => id === "1Y")?.timeframe, "1D");
  assert.equal(DEFAULT_TIME_NAVIGATION_CATALOG.shortcuts.find(({ id }) => id === "5Y")?.timeframe, "1W");
});

test("local range fallback uses UTC calendar boundaries and all fits the chart", () => {
  const anchor = Date.UTC(2026, 2, 31, 12) / 1000;
  const oneMonth = resolveTimeNavigationShortcutLocally("1M", anchor);
  assert.equal(new Date(oneMonth.from! * 1000).toISOString(), "2026-02-28T12:00:00.000Z");
  assert.equal(oneMonth.to, anchor);

  const all = resolveTimeNavigationShortcutLocally("All", anchor);
  assert.equal(all.mode, "all");
  assert.equal(all.from, undefined);
  assert.equal(all.to, undefined);
});
