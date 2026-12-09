import assert from "node:assert/strict";
import { test } from "node:test";

import {
  CUSTOM_TIMEFRAME_GROUP_LABEL,
  DEFAULT_FAVORITE_TIMEFRAMES,
  TIMEFRAME_MENU_GROUPS,
  addFavoriteTimeframe,
  catalogTimeframes,
  customFavoriteTimeframes,
  customIntervalToTimeframe,
  initiallyCollapsedTimeframeGroups,
  migrateLegacyDefaultFavorites,
  normalizeFavoriteTimeframes,
  resolveTimeframeShortcut,
  timeframeMenuGroups,
  timeframeWidthLabel,
  toggleFavoriteTimeframe,
  timeframeMenuLabel,
  timeRangeShortLabel,
  timeframeShortLabel,
  visibleToolbarTimeframes,
  timeframeSupportsData,
} from "../../src/components/toolbar/timeframeSelectorModel";
import {
  DEFAULT_TIMEFRAMES,
  deriveAggregationPlan,
  isTimeframe,
  parseTimeframe,
  timeframeSeconds,
} from "../../src/types/timeframe";

// Hand-written snapshot of the default interval catalog. The MINUTES list was
// corrected against a real TradingView Desktop 3.4.1 interval-menu capture
// (2026-10-24): TradingView's default menu is 1 / 3 / 5 / 15 / 30 / 45 minutes,
// so neither 2m nor 10m is a catalog entry here. Both remain valid custom
// intervals and are covered by the regression spec below.
// Deliberately NOT derived from DEFAULT_TIMEFRAMES — this must stay an
// independent snapshot so that adding an entry to DEFAULT_TIMEFRAMES
// fails the test below instead of silently updating both sides.
const TRADINGVIEW_CATALOG_TIMEFRAMES = [
  "1m", "3m", "5m", "15m", "30m", "45m",
  "1H", "2H", "3H", "4H", "1D", "1W", "1M",
  // TV's Days group also lists 3 / 6 / 12 months. They are catalog entries here
  // because they aggregate from the native 1M period by calendar month.
  "3M", "6M", "12M",
] as const;

test("Chinese toolbar intervals use localized unit labels", () => {
  assert.equal(timeframeShortLabel("1m", "zh"), "1分");
  assert.equal(timeframeShortLabel("15m", "zh"), "15分");
  assert.equal(timeframeShortLabel("4H", "zh"), "4小时");
  assert.equal(timeframeShortLabel("1D", "zh"), "天");
  assert.equal(timeframeShortLabel("1W", "zh"), "周");
  assert.equal(timeframeShortLabel("1M", "zh"), "月");
  assert.equal(timeframeShortLabel("3M", "zh"), "3月");
  assert.equal(timeframeShortLabel("1t", "zh"), "1T");
  assert.equal(timeframeShortLabel("10t", "zh"), "10T");
  assert.equal(timeframeShortLabel("15m", "en"), "15m");
});

test("Chinese bottom time-range shortcuts use TradingView full-range labels", () => {
  assert.equal(timeRangeShortLabel("1D", "zh"), "1天");
  assert.equal(timeRangeShortLabel("5D", "zh"), "5天");
  assert.equal(timeRangeShortLabel("1M", "zh"), "1个月");
  assert.equal(timeRangeShortLabel("3M", "zh"), "3个月");
  assert.equal(timeRangeShortLabel("6M", "zh"), "6个月");
  assert.equal(timeRangeShortLabel("YTD", "zh"), "YTD");
  assert.equal(timeRangeShortLabel("1Y", "zh"), "1年");
  assert.equal(timeRangeShortLabel("5Y", "zh"), "5年");
  assert.equal(timeRangeShortLabel("All", "zh"), "全部");
  assert.equal(timeRangeShortLabel("1D", "en"), "1D");
  assert.equal(timeRangeShortLabel("All", "en"), "All");
});

test("Chinese interval menu uses TradingView tick and range labels", () => {
  assert.equal(timeframeMenuLabel("1 tick", "zh-CN"), "1T");
  assert.equal(timeframeMenuLabel("100 ticks", "zh-CN"), "100T");
  assert.equal(timeframeMenuLabel("1 range", "zh-CN"), "1等级");
  assert.equal(timeframeMenuLabel("1000 ranges", "zh-CN"), "1000等级");
});

test("timeframe selector defaults to TradingView-style favorites", () => {
  assert.deepEqual(DEFAULT_FAVORITE_TIMEFRAMES, ["1m", "5m", "15m", "1D"]);
});

test("legacy default favorites gain the TradingView day chip", () => {
  assert.deepEqual(
    migrateLegacyDefaultFavorites(["15m", "1m", "5m"], false),
    ["1m", "5m", "15m", "1D"],
  );
  assert.deepEqual(
    migrateLegacyDefaultFavorites(["1m", "15m"], false),
    ["1m", "15m"],
  );
  assert.deepEqual(
    migrateLegacyDefaultFavorites(["1m", "5m", "15m", "1H"], false),
    ["1m", "5m", "15m", "1H"],
  );
  assert.deepEqual(
    migrateLegacyDefaultFavorites(["1m", "5m", "15m"], true),
    ["1m", "5m", "15m"],
  );
});

test("timeframe favorites keep custom widths but drop malformed values", () => {
  assert.deepEqual(
    normalizeFavoriteTimeframes(["5m", "tick:1", "5m", "1D", "17m"]),
    // "tick:1" is not a width and is dropped; "17m" is a legal custom width and
    // sorts after the catalog entries instead of ahead of them.
    ["5m", "1D", "17m"],
  );
});

test("favorite toggle keeps toolbar order by interval catalog", () => {
  assert.deepEqual(toggleFavoriteTimeframe(["15m", "1m"], "5m"), [
    "1m",
    "5m",
    "15m",
  ]);
  assert.deepEqual(toggleFavoriteTimeframe(["1m", "5m", "15m"], "5m"), [
    "1m",
    "15m",
  ]);
});

test("custom interval add keeps existing favorites and never toggles off", () => {
  assert.deepEqual(addFavoriteTimeframe(["1m", "15m"], "5m"), [
    "1m",
    "5m",
    "15m",
  ]);
  assert.deepEqual(addFavoriteTimeframe(["1m", "5m", "15m"], "5m"), [
    "1m",
    "5m",
    "15m",
  ]);
});

test("toolbar shows active interval even when it is not favorited", () => {
  assert.deepEqual(visibleToolbarTimeframes(["1m", "5m", "15m"], "1H"), [
    "1m",
    "5m",
    "15m",
    "1H",
  ]);
});

test("toolbar inserts new favorite intervals by unit and amount", () => {
  const favorites = addFavoriteTimeframe(["1m", "5m", "15m", "1D", "45s"], "7m");
  assert.deepEqual(visibleToolbarTimeframes(favorites, "1D"), ["45s", "1m", "5m", "7m", "15m", "1D"]);
  assert.deepEqual(visibleToolbarTimeframes(toggleFavoriteTimeframe(favorites, "7m"), "1D"), [
    "45s", "1m", "5m", "15m", "1D",
  ]);
});

test("DEFAULT_TIMEFRAMES matches the hand-written TradingView catalog snapshot", () => {
  // This case is deliberately isolated: adding "7m" (or any other entry) to
  // DEFAULT_TIMEFRAMES must fail *this* assertion, not be absorbed by a
  // derived constant or by the menu catalog copy.
  assert.deepEqual(DEFAULT_TIMEFRAMES, [...TRADINGVIEW_CATALOG_TIMEFRAMES]);
});

test("enabled timeframe menu entries match DEFAULT_TIMEFRAMES", () => {
  // "Enabled" means the active data source can serve it. Rows marked `noData`
  // (3 / 6 / 12 months) carry a parseable width but are absent from the MT5
  // feed, so they must not be counted as enabled catalog entries.
  const enabled = TIMEFRAME_MENU_GROUPS.flatMap((group) =>
    group.items.flatMap((item) =>
      item.timeframe && timeframeSupportsData(item) ? [item.timeframe] : [],
    ),
  );
  assert.deepEqual(enabled, [...DEFAULT_TIMEFRAMES]);
});

test("timeframe menu labels use Chinese unit names while preserving English copy", () => {
  assert.equal(timeframeMenuLabel("SECONDS", "zh-CN"), "秒");
  assert.equal(timeframeMenuLabel("1 minute", "zh-CN"), "1 分钟");
  assert.equal(timeframeMenuLabel("2 hours", "zh-HK"), "2 小时");
  assert.equal(timeframeMenuLabel("1 minute", "en"), "1 minute");
  // Group headers and tick rows now carry TradingView's own zh strings, taken
  // from the 2026-11-15 interval-menu capture rather than invented here.
  assert.equal(timeframeMenuLabel("TICKS", "zh-CN"), "Ticks");
  assert.equal(timeframeMenuLabel("DAYS", "zh-CN"), "天");
  assert.equal(timeframeMenuLabel("RANGE", "zh-CN"), "范围");
  assert.equal(timeframeMenuLabel("1 tick", "en"), "1 tick");
});

test("custom interval dialog maps supported values to chart timeframes", () => {
  assert.equal(customIntervalToTimeframe("minutes", "1"), "1m");
  assert.equal(customIntervalToTimeframe("minutes", "30"), "30m");
  assert.equal(customIntervalToTimeframe("minutes", "2"), "2m");
  // 2m and 10m are no longer catalog entries, but both must remain addable as
  // custom intervals — this is the regression guard for the deletion above.
  assert.equal(customIntervalToTimeframe("minutes", "10"), "10m");
  assert.equal(customIntervalToTimeframe("minutes", "45"), "45m");
  assert.equal(customIntervalToTimeframe("hours", "3"), "3H");
  assert.equal(customIntervalToTimeframe("hours", "2"), "2H");
  assert.equal(customIntervalToTimeframe("days", "1"), "1D");
  assert.equal(customIntervalToTimeframe("weeks", "1"), "1W");
  assert.equal(customIntervalToTimeframe("months", "1"), "1M");
});

test("2m and 10m are absent from the default menu but remain valid custom widths", () => {
  const menuTimeframes = TIMEFRAME_MENU_GROUPS.flatMap((group) =>
    group.items.flatMap((item) => (item.timeframe ? [item.timeframe] : [])),
  );
  assert.equal(menuTimeframes.includes("2m"), false);
  assert.equal(menuTimeframes.includes("10m"), false);
  assert.equal(DEFAULT_TIMEFRAMES.includes("2m"), false);
  assert.equal(DEFAULT_TIMEFRAMES.includes("10m"), false);
  // Adding them as favourites must survive normalization; they sort after the
  // catalog entries because they are no longer catalogued.
  assert.deepEqual(
    normalizeFavoriteTimeframes(["1m", "2m", "10m", "5m"]),
    ["1m", "5m", "2m", "10m"],
  );
  assert.deepEqual(addFavoriteTimeframe(["1m", "5m"], "2m"), [
    "1m",
    "5m",
    "2m",
  ]);
  assert.deepEqual(addFavoriteTimeframe(["1m", "5m"], "10m"), [
    "1m",
    "5m",
    "10m",
  ]);
});

test("custom interval dialog accepts any positive whole interval", () => {
  // This used to be a fixed allow-list of the 15 catalog values, so "17" under
  // minutes returned null and the dialog silently did nothing. A 17-minute bar
  // is representable by aggregating seventeen 1-minute bars, so the only
  // question left is whether a provider can serve it — not whether it parses.
  assert.equal(customIntervalToTimeframe("minutes", "17"), "17m");
  assert.equal(customIntervalToTimeframe("minutes", "7"), "7m");
  assert.equal(customIntervalToTimeframe("hours", "5"), "5H");
  assert.equal(customIntervalToTimeframe("seconds", "30"), "30s");
  assert.equal(customIntervalToTimeframe("days", "3"), "3D");
  assert.equal(customIntervalToTimeframe("weeks", "2"), "2W");
  assert.equal(customIntervalToTimeframe("months", "3"), "3M");
});

test("custom interval dialog rejects values that are not a bar width", () => {
  // "range" selects a date span, not a bar width.
  assert.equal(customIntervalToTimeframe("range", "1"), null);
  assert.equal(customIntervalToTimeframe("minutes", "1.5"), null);
  assert.equal(customIntervalToTimeframe("minutes", "0"), null);
  assert.equal(customIntervalToTimeframe("minutes", "-3"), null);
  assert.equal(customIntervalToTimeframe("minutes", ""), null);
});

test("quick timeframe shortcut resolves TradingView-style interval input", () => {
  assert.equal(resolveTimeframeShortcut("1"), "1m");
  assert.equal(resolveTimeframeShortcut("15"), "15m");
  assert.equal(resolveTimeframeShortcut("2"), "2m");
  assert.equal(resolveTimeframeShortcut("10"), "10m");
  assert.equal(resolveTimeframeShortcut("45"), "45m");
  assert.equal(resolveTimeframeShortcut("3H"), "3H");
  assert.equal(resolveTimeframeShortcut("60"), "1H");
  assert.equal(resolveTimeframeShortcut("120"), "2H");
  assert.equal(resolveTimeframeShortcut("240"), "4H");
  assert.equal(resolveTimeframeShortcut("1440"), "1D");
  assert.equal(resolveTimeframeShortcut("2H"), "2H");
  assert.equal(resolveTimeframeShortcut("4h"), "4H");
  assert.equal(resolveTimeframeShortcut("1D"), "1D");
  assert.equal(resolveTimeframeShortcut("1d"), "1D");
  assert.equal(resolveTimeframeShortcut("1W"), "1W");
  assert.equal(resolveTimeframeShortcut("1M"), "1M");
  assert.equal(resolveTimeframeShortcut("1m"), "1m");
  assert.equal(resolveTimeframeShortcut(" 30m "), "30m");
});

test("quick timeframe shortcut accepts any whole interval the chart can build", () => {
  // 17 minutes, 5 hours and 12 days used to be rejected because the resolver
  // shared the toolbar's fixed catalog. They are legal widths now.
  assert.equal(resolveTimeframeShortcut("17"), "17m");
  assert.equal(resolveTimeframeShortcut("5H"), "5H");
  assert.equal(resolveTimeframeShortcut("12D"), "12D");
});

test("quick timeframe shortcut rejects malformed intervals", () => {
  assert.equal(resolveTimeframeShortcut("0"), null);
  assert.equal(resolveTimeframeShortcut("-1"), null);
  assert.equal(resolveTimeframeShortcut("1MM"), null);
  assert.equal(resolveTimeframeShortcut("M"), null);
  assert.equal(resolveTimeframeShortcut(""), null);
});

/**
 * A group collapses only when *every* row in it lacks a data source.
 *
 * This is the user's stated rule: fold the submenu when the whole submenu has no
 * data (Ticks / seconds / range today), but keep it expanded when only a few rows are
 * unavailable — those simply render greyed with the "(no data)" suffix (3 / 6 /
 * 12 months inside Days). The derivation keeps the rule honest: a group expands by
 * itself once a provider starts supporting any one of its rows.
 */
test("interval groups collapse only when every row lacks a data source", () => {
  const collapsed = initiallyCollapsedTimeframeGroups();
  assert.deepEqual(collapsed, ["TICKS", "SECONDS", "RANGE"]);

  for (const group of TIMEFRAME_MENU_GROUPS) {
    const anyUsable = group.items.some((item) => timeframeSupportsData(item));
    assert.equal(
      collapsed.includes(group.label),
      !anyUsable,
      `${group.label} collapsed state must follow whether any row has data`,
    );
  }

  // Days stays expanded: every row in it is servable, including 3 / 6 / 12 months
  // which aggregate from the native 1M period by calendar month.
  const days = TIMEFRAME_MENU_GROUPS.find((group) => group.label === "DAYS");
  assert.ok(days);
  assert.equal(collapsed.includes("DAYS"), false);
  assert.deepEqual(
    days.items.filter((item) => !timeframeSupportsData(item)).map((item) => item.timeframe),
    [],
  );
});

test("timeframe parsing derives bar duration for any width the chart can build", () => {
  assert.deepEqual(parseTimeframe("7m"), { value: 7, unit: "m", seconds: 420 });
  assert.deepEqual(parseTimeframe("30s"), { value: 30, unit: "s", seconds: 30 });
  assert.deepEqual(parseTimeframe("45m"), { value: 45, unit: "m", seconds: 2700 });
  assert.deepEqual(parseTimeframe("2H"), { value: 2, unit: "H", seconds: 7200 });
  assert.deepEqual(parseTimeframe("1D"), { value: 1, unit: "D", seconds: 86400 });
  // Case is significant: minutes are lower-case, months upper-case.
  assert.equal(parseTimeframe("1m")?.seconds, 60);
  assert.equal(parseTimeframe("1M")?.seconds, 2592000);
  // Tick bars carry a count, not a duration.
  assert.deepEqual(parseTimeframe("1000t"), { value: 1000, unit: "t", seconds: null });
  assert.equal(timeframeSeconds("1000t"), null);
});

test("timeframe parsing rejects values that are not a bar width", () => {
  for (const value of ["", "m", "0m", "-5m", "1.5m", "07m", "7x", "7", " 7m"]) {
    assert.equal(parseTimeframe(value), null, `expected ${JSON.stringify(value)} to be rejected`);
    assert.equal(isTimeframe(value), false);
  }
  assert.equal(isTimeframe("7m"), true);
  assert.equal(isTimeframe(7), false);
});

test("aggregation plans build custom widths from the largest divisible base", () => {
  // A 7-minute bar is seven 1-minute bars; a 20-minute bar is four 5-minute
  // bars. Preferring the larger base keeps the number of fetched source bars
  // (and therefore the request size) down.
  assert.deepEqual(deriveAggregationPlan("7m"), { base: "1m", bars: 7 });
  assert.deepEqual(deriveAggregationPlan("20m"), { base: "5m", bars: 4 });
  assert.deepEqual(deriveAggregationPlan("6m"), { base: "1m", bars: 6 });
  assert.deepEqual(deriveAggregationPlan("6H"), { base: "5m", bars: 72 });
  assert.deepEqual(deriveAggregationPlan("3D"), { base: "5m", bars: 864 });
});

test("aggregation declines widths that cannot be built upwards", () => {
  // Catalog intervals are requested directly, not rebuilt from lower bars.
  for (const native of ["1m", "5m", "15m", "2H", "1D", "1W", "1M"]) {
    assert.equal(deriveAggregationPlan(native), null, `${native} must not be aggregated`);
  }
  // At or below the smallest base there is nothing to aggregate from.
  assert.equal(deriveAggregationPlan("30s"), null);
  // Tick bars have no duration at all.
  assert.equal(deriveAggregationPlan("1000t"), null);
  // Malformed input.
  assert.equal(deriveAggregationPlan("nonsense"), null);
});

/**
 * Regression: the interval menu used to render only the hard-coded catalog, so
 * a width added through "Add custom interval..." appeared in the toolbar and
 * then could never be found again in the menu. The menu is now derived from the
 * same favourite list the toolbar uses.
 */
test("an added custom interval is listed in the interval menu", () => {
  const groups = timeframeMenuGroups(["1m", "5m", "15m", "10m"]);
  assert.equal(groups.length, TIMEFRAME_MENU_GROUPS.length + 1);
  const custom = groups[groups.length - 1];
  assert.equal(custom.label, CUSTOM_TIMEFRAME_GROUP_LABEL);
  assert.equal(custom.custom, true);
  assert.deepEqual(
    custom.items.map((item) => item.timeframe),
    ["10m"],
  );
  // The catalog groups keep their identity and order; the custom group is
  // appended instead of being interleaved, so the 13 built-ins do not move.
  assert.deepEqual(
    groups.slice(0, TIMEFRAME_MENU_GROUPS.length).map((group) => group.label),
    TIMEFRAME_MENU_GROUPS.map((group) => group.label),
  );
});

test("the interval menu has six catalog groups when nothing custom was added", () => {
  const groups = timeframeMenuGroups(DEFAULT_FAVORITE_TIMEFRAMES);
  assert.equal(groups.length, 6);
  assert.deepEqual(
    groups.map((group) => group.label),
    ["TICKS", "SECONDS", "MINUTES", "HOURS", "DAYS", "RANGE"],
  );
  assert.equal(groups.some((group) => group.custom), false);
  // Same result as the static catalog the rest of the app still imports.
  assert.deepEqual(groups, TIMEFRAME_MENU_GROUPS);
});

test("the custom group keeps every added width in the order they were starred", () => {
  const groups = timeframeMenuGroups(["1m", "5m", "15m", "2m", "17m", "10m"]);
  const custom = groups[groups.length - 1];
  assert.equal(custom.custom, true);
  assert.deepEqual(
    custom.items.map((item) => item.timeframe),
    // Catalog entries sort first; custom widths keep their insertion order so a
    // second added width does not jump ahead of the first one.
    ["2m", "17m", "10m"],
  );
  // A width is listed once even if the favourite array contains duplicates.
  assert.deepEqual(
    customFavoriteTimeframes(["10m", "1m", "10m"]),
    ["10m"],
  );
});

test("deleting a custom interval removes it from the menu again", () => {
  const withCustom = addFavoriteTimeframe(["1m", "5m"], "10m");
  assert.equal(timeframeMenuGroups(withCustom).length, 7);
  const deleted = toggleFavoriteTimeframe(withCustom, "10m");
  assert.deepEqual(deleted, ["1m", "5m"]);
  assert.equal(timeframeMenuGroups(deleted).length, 6);
  assert.deepEqual(customFavoriteTimeframes(deleted), []);
});

test("custom widths stay non-catalog while still being listed in the menu", () => {
  const catalog = catalogTimeframes();
  assert.equal(catalog.size, DEFAULT_TIMEFRAMES.length);
  assert.equal(catalog.has("10m"), false);
  assert.equal(catalog.has("17m"), false);
  const custom = timeframeMenuGroups(["10m"])[6];
  assert.equal(custom.custom, true);
  // Listing a width in the menu must not make it a catalog interval: the
  // aggregation planner keys off DEFAULT_TIMEFRAMES, so a 10m bar is still
  // rebuilt from lower bars (the largest divisible base, 5m here).
  assert.equal(deriveAggregationPlan("10m")?.base, "5m");
});

test("custom menu labels name any width in both languages", () => {
  assert.equal(timeframeWidthLabel("10m", "zh-CN"), "10 分钟");
  assert.equal(timeframeWidthLabel("10m", "en"), "10 minutes");
  assert.equal(timeframeWidthLabel("1m", "zh-HK"), "1 分钟");
  assert.equal(timeframeWidthLabel("1m", "en"), "1 minute");
  assert.equal(timeframeWidthLabel("7m", "zh-CN"), "7 分钟");
  assert.equal(timeframeWidthLabel("7m", "en"), "7 minutes");
  assert.equal(timeframeWidthLabel("30s", "zh-CN"), "30 秒");
  assert.equal(timeframeWidthLabel("30s", "en"), "30 seconds");
  assert.equal(timeframeWidthLabel("5H", "zh-CN"), "5 小时");
  assert.equal(timeframeWidthLabel("5H", "en"), "5 hours");
  assert.equal(timeframeWidthLabel("3D", "zh-CN"), "3 天");
  assert.equal(timeframeWidthLabel("2W", "en"), "2 weeks");
  assert.equal(timeframeWidthLabel("3M", "zh-CN"), "3 个月");
  assert.equal(timeframeWidthLabel("3M", "en"), "3 months");
  // The custom group header is translated too.
  assert.equal(timeframeMenuLabel(CUSTOM_TIMEFRAME_GROUP_LABEL, "zh-CN"), "自定义");
  assert.equal(timeframeMenuLabel(CUSTOM_TIMEFRAME_GROUP_LABEL, "en"), "CUSTOM");
});
