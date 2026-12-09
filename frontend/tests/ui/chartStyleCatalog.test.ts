import assert from "node:assert/strict";
import test from "node:test";
import {
  CHART_STYLE_FAVORITES_KEY,
  CHART_STYLE_LABEL_KEYS,
  CHART_STYLE_MENU_GROUPS,
  chartStyleAvailability,
  chartStyleMenuGroups,
  favoriteChartStyles,
  hasToolbarQuickChartStyles,
  hasToolbarChartStyleMenuChevron,
  isRenderableChartStyle,
  parseChartStyleFavorites,
  toolbarQuickChartStyles,
} from "../../src/components/toolbar/chartStyleCatalog";
import { TRADINGVIEW_RANGE_GLYPH_PATH } from "../../src/components/toolbar/chartStyleGlyphPaths";
import {
  CHART_CHART_STYLES,
  DEFAULT_CHART_SETTINGS,
  sanitizeChartSettings,
} from "../../src/store/chartSettingsModel";

test("menu groups mirror the measured TradingView structure", () => {
  // TV Desktop 3.5 measured six groups separated by five dividers.
  assert.equal(CHART_STYLE_MENU_GROUPS.length, 6);
  const flat = CHART_STYLE_MENU_GROUPS.flat();
  assert.equal(flat.length, 21);
  assert.equal(new Set(flat).size, 21, "every style id appears exactly once");
  // The menu order is also the persisted-model order, so both stay in sync.
  assert.deepEqual(flat, [...CHART_CHART_STYLES]);
  // The first group starts with bars exactly like TV's menu.
  assert.equal(CHART_STYLE_MENU_GROUPS[0][0], "bars");
});

test("availability matches the measured TV paywall and engine scope", () => {
  const membership = [
    "volumeCandles",
    "volumeFootprint",
    "timePriceOpportunity",
    "sessionVolumeProfile",
  ];
  for (const id of membership) {
    assert.equal(chartStyleAvailability(id as never), "membershipLocked");
    assert.equal(isRenderableChartStyle(id as never), false);
  }
  const notImplemented: string[] = [];
  for (const id of notImplemented) {
    assert.equal(chartStyleAvailability(id as never), "notImplemented");
    assert.equal(isRenderableChartStyle(id as never), false);
  }
  for (const id of ["renko", "kagi", "pointAndFigure"]) {
    assert.equal(chartStyleAvailability(id as never), "renderable");
    assert.equal(isRenderableChartStyle(id as never), true);
  }
  assert.equal(chartStyleAvailability("lineBreak"), "renderable");
  assert.equal(isRenderableChartStyle("lineBreak"), true);
  assert.equal(chartStyleAvailability("range"), "renderable");
  assert.equal(isRenderableChartStyle("range"), true);
  const renderable = CHART_STYLE_MENU_GROUPS.flat().filter(isRenderableChartStyle);
  assert.equal(renderable.length, 17);
});

test("range glyph keeps the exact path from TradingView extraction", () => {
  assert.equal(
    TRADINGVIEW_RANGE_GLYPH_PATH,
    "M10.5 9v12M7 18.5h3.5M14 9.5h-3.5M19.5 3v12M16 6.5h3.5M23 14.5h-3.5M18.5 19.5h2a1 1 0 1 0 0-2h-2V22v-2.5zM21.5 22L20 19.5",
  );
});

test("every style has a translation key in all five locales", () => {
  // The key map covers the whole union; localization.test.ts verifies the
  // locales themselves, this only asserts the wiring is complete.
  for (const id of CHART_CHART_STYLES) {
    assert.ok(CHART_STYLE_LABEL_KEYS[id], `missing label key for ${id}`);
  }
});

test("favorites parser keeps known ids in order and drops garbage", () => {
  assert.deepEqual(parseChartStyleFavorites(["bars", "candles"]), ["bars", "candles"]);
  // Duplicates collapse to the first occurrence.
  assert.deepEqual(parseChartStyleFavorites(["bars", "bars", "line"]), ["bars", "line"]);
  // Unknown ids and non-arrays never make it into state.
  assert.deepEqual(parseChartStyleFavorites(["nonsense", "kagi"]), ["kagi"]);
  assert.deepEqual(parseChartStyleFavorites("bars"), []);
  assert.deepEqual(parseChartStyleFavorites(null), []);
  // Round-trip through a JSON payload like the persisted storage one.
  const payload = JSON.stringify(["kagi", "bars"]);
  assert.deepEqual(parseChartStyleFavorites(JSON.parse(payload)), ["kagi", "bars"]);
});

test("sanitize accepts every catalog style and keeps the default", () => {
  for (const id of CHART_CHART_STYLES) {
    const sanitized = sanitizeChartSettings({ symbol: { style: id } });
    assert.equal(sanitized.symbol.style, id);
  }
  const fallback = sanitizeChartSettings({ symbol: { style: "nonsense" } });
  assert.equal(fallback.symbol.style, DEFAULT_CHART_SETTINGS.symbol.style);
  assert.equal(CHART_STYLE_FAVORITES_KEY.length > 0, true);
});

// --- Toolbar quick-style row ------------------------------------------------
// Measured on TradingView Desktop 3.5 by A/B star toggling (2026-11-16): the
// quick-style set contains the active style plus renderable favourites. With
// only one entry, its menu trigger shows the active glyph; additional entries
// get separate quick buttons.

test("toolbar quick row includes the current style with renderable favourites", () => {
  // The four styles starred in the measured session, catalog order.
  const starred = ["volumeFootprint", "highLow", "columns", "lineWithMarkers"];
  const toolbar = toolbarQuickChartStyles(starred, "candles");
  // Only renderable styles get a button: volumeFootprint is membership-locked.
  // The survivors come back in catalog order, not in the order they were starred.
  assert.deepEqual(toolbar, ["candles", "lineWithMarkers", "columns", "highLow"]);
  // Renderable favourites remain catalog ordered, with the current style
  // included whether or not it is starred.
  const renderableOnly = ["columns", "lineWithMarkers", "area", "candles"];
  assert.equal(toolbarQuickChartStyles(renderableOnly, "candles").length, renderableOnly.length);
  assert.deepEqual(toolbarQuickChartStyles(renderableOnly.slice(1), "candles"), [
    "candles",
    "lineWithMarkers",
    "area",
  ]);
});

test("toolbar quick row follows catalog order, not click order", () => {
  // Starring in reverse must not reverse the buttons: a favourite is a
  // membership flag, not a position.
  const reverse = ["range", "candles", "bars"];
  assert.deepEqual(toolbarQuickChartStyles(reverse, "line"), ["bars", "candles", "line", "range"]);
  // Re-starring an existing favourite never reshuffles the row.
  assert.deepEqual(
    toolbarQuickChartStyles([...reverse, "candles"], "line"),
    toolbarQuickChartStyles(reverse, "line"),
  );
});

test("toolbar quick row keeps the current shortcut while favourites change", () => {
  const base = ["candles", "line"];
  const grown = [...base, "area"];
  const shrunk = base.slice(0, 1);
  assert.deepEqual(toolbarQuickChartStyles(base, "candles"), ["candles", "line"]);
  assert.deepEqual(toolbarQuickChartStyles(grown, "candles"), ["candles", "line", "area"]);
  assert.deepEqual(toolbarQuickChartStyles(shrunk, "line"), ["candles", "line"]);
  // Removing the current style from favourites keeps its active shortcut.
  assert.ok(toolbarQuickChartStyles(shrunk, "line").includes("line"));
});

test("empty favourites still show the current style", () => {
  assert.deepEqual(toolbarQuickChartStyles([], "candles"), ["candles"]);
  assert.equal(hasToolbarQuickChartStyles([], "candles"), true);
  assert.equal(hasToolbarQuickChartStyles(["candles"], "candles"), true);
  // Renderable non-time styles survive the favourites filter alongside the
  // active style, in catalog order.
  assert.deepEqual(toolbarQuickChartStyles(["kagi", "range"], "candles"), [
    "candles",
    "kagi",
    "range",
  ]);
});

test("style-menu chevron is only shown when the quick-style row has at least two styles", () => {
  assert.equal(hasToolbarChartStyleMenuChevron([], "candles"), false);
  assert.equal(hasToolbarChartStyleMenuChevron(["candles"], "candles"), false);
  assert.equal(hasToolbarChartStyleMenuChevron(["line"], "candles"), true);
  assert.equal(hasToolbarChartStyleMenuChevron(["range"], "candles"), true);
  // A membership-locked favourite is still dropped, so the row stays single.
  assert.equal(hasToolbarChartStyleMenuChevron(["volumeCandles"], "candles"), false);
});

test("toolbar quick row drops ids the renderer cannot draw", () => {
  const everything = [...CHART_STYLE_MENU_GROUPS.flat()];
  const quick = toolbarQuickChartStyles(everything, "candles");
  // Only implemented styles plus the active style enter the quick row.
  assert.equal(quick.length, 17);
  for (const id of quick) assert.equal(isRenderableChartStyle(id), true);
  // Membership-gated styles never become shortcuts.
  const dropped = everything.filter((id) => !quick.includes(id));
  assert.deepEqual([...dropped].sort(), [
    "sessionVolumeProfile",
    "timePriceOpportunity",
    "volumeCandles",
    "volumeFootprint",
  ]);
});

test("toolbar quick row ignores duplicate and unknown ids", () => {
  assert.deepEqual(toolbarQuickChartStyles(["bars", "bars", "nonsense"], "candles"), ["bars", "candles"]);
  assert.deepEqual(toolbarQuickChartStyles(["unknown-id"], "candles"), ["candles"]);
  // `favoriteChartStyles` is the shared primitive the toolbar row builds on.
  assert.deepEqual(toolbarQuickChartStyles(["area"], "candles"), ["candles", ...favoriteChartStyles(["area"])]);
});

// --- Menu shape ------------------------------------------------------------

test("style menu stays flat when styles are starred", () => {
  // Measured TV 3.5: starring never grows the menu into a "Favorites" group. The row
  // count and the group structure are identical before and after.
  const none = chartStyleMenuGroups([]);
  const some = chartStyleMenuGroups(["candles", "area", "bars"]);
  assert.equal(some.length, none.length);
  assert.equal(some.length, 6);
  assert.equal(some.flat().length, 21);
  // Every style stays in its original group, so nothing moves or duplicates.
  assert.deepEqual(some.map((group) => [...group]), none.map((group) => [...group]));
  assert.deepEqual(some[0], ["bars", "candles", "hollowCandles", "volumeCandles"]);
});
