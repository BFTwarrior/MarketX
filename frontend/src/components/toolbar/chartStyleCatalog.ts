import type { TranslationKey } from "@/i18n/localization";
import type { ChartChartStyle } from "@/store/chartSettingsModel";

/**
 * Presentation data for the toolbar chart-style menu, measured from TradingView
 * Desktop 3.5.0 (CDP, 2026-11-15 — evidence lives in the 2026-11-15-tv-parity
 * iteration folder).
 *
 * TV renders the menu as 6 groups separated by 5 dividers; every id below
 * appears exactly once. This module is intentionally pure (no React, no jotai)
 * so the Node unit suite can assert the group structure against the model.
 */
export const CHART_STYLE_MENU_GROUPS: readonly (readonly ChartChartStyle[])[] = [
  ["bars", "candles", "hollowCandles", "volumeCandles"],
  ["line", "lineWithMarkers", "stepLine"],
  ["area", "hlcArea", "baseline"],
  ["columns", "highLow"],
  ["volumeFootprint", "timePriceOpportunity", "sessionVolumeProfile"],
  ["heikinAshi", "renko", "lineBreak", "kagi", "pointAndFigure", "range"],
];

/** Why a menu row is grayed out. Membership tiers are TV's own paywall labels. */
export type ChartStyleAvailability =
  | "renderable"
  | "membershipLocked"
  | "notImplemented";

/**
 * Styles TradingView gates behind a paid plan. Measured on a Basic account:
 * clicking the row only opens the upgrade pitch, the chart style never
 * applies. Recorded in the premium-feature block list per the user's no-bypass rule.
 */
const MEMBERSHIP_LOCKED: ReadonlySet<ChartChartStyle> = new Set([
  "volumeCandles",
  "volumeFootprint",
  "timePriceOpportunity",
  "sessionVolumeProfile",
]);

/** No chart styles are currently deferred by the engine. */
const NOT_IMPLEMENTED: ReadonlySet<ChartChartStyle> = new Set();

export function chartStyleAvailability(id: ChartChartStyle): ChartStyleAvailability {
  if (MEMBERSHIP_LOCKED.has(id)) return "membershipLocked";
  if (NOT_IMPLEMENTED.has(id)) return "notImplemented";
  return "renderable";
}

/** Styles the chart renderer can actually draw today. */
export function isRenderableChartStyle(id: ChartChartStyle): boolean {
  return chartStyleAvailability(id) === "renderable";
}

/**
 * Menu labels per style. zh names are the strings measured verbatim from the
 * TV menu DOM; the other languages use TradingView's standard product names.
 */
export const CHART_STYLE_LABEL_KEYS: Record<ChartChartStyle, TranslationKey> = {
  bars: "chartStyle.bars",
  candles: "chartStyle.candles",
  hollowCandles: "chartStyle.hollowCandles",
  volumeCandles: "chartStyle.volumeCandles",
  line: "chartStyle.line",
  lineWithMarkers: "chartStyle.lineWithMarkers",
  stepLine: "chartStyle.stepLine",
  area: "chartStyle.area",
  hlcArea: "chartStyle.hlcArea",
  baseline: "chartStyle.baseline",
  columns: "chartStyle.columns",
  highLow: "chartStyle.highLow",
  volumeFootprint: "chartStyle.volumeFootprint",
  timePriceOpportunity: "chartStyle.timePriceOpportunity",
  sessionVolumeProfile: "chartStyle.sessionVolumeProfile",
  heikinAshi: "chartStyle.heikinAshi",
  renko: "chartStyle.renko",
  lineBreak: "chartStyle.lineBreak",
  kagi: "chartStyle.kagi",
  pointAndFigure: "chartStyle.pointAndFigure",
  range: "chartStyle.range",
};

/** localStorage key for the ☆ favourites. */
export const CHART_STYLE_FAVORITES_KEY = "marketlens.chart-style-favorites.v1";

/** Label used for the favourites heading in related chart-style UI. */
export const CHART_STYLE_FAVORITE_GROUP_LABEL = "收藏";

/**
 * Every style in TradingView catalogue order, grouped as shown in its menu.
 * Favourites do not create or reorder menu groups; they only affect toolbar
 * shortcuts and the star state on their existing menu rows.
 */
export function allChartStyles(): ChartChartStyle[] {
  return CHART_STYLE_MENU_GROUPS.flatMap((group) => [...group]);
}

/**
 * Favourited styles, in catalog order, restricted to what the renderer can draw.
 *
 * Catalog order (not click order) matches `normalizeFavoriteTimeframes`: a
 * favourite is a membership flag, not a position, so re-starring something must
 * not shuffle the toolbar.
 *
 * Unrenderable styles are dropped rather than shown greyed in the favourites
 * group: a favourite is a one-click shortcut, and a shortcut that cannot be
 * clicked is dead weight in the one place the user looks first. They stay
 * visible (greyed) in their original group, so nothing becomes unreachable.
 */
export function favoriteChartStyles(favorites: readonly string[]): ChartChartStyle[] {
  const marked = new Set(parseChartStyleFavorites(favorites));
  return allChartStyles().filter((id) => marked.has(id) && isRenderableChartStyle(id));
}

/**
 * Menu groups exactly as TradingView renders them.
 *
 * Measured twice on Desktop 3.5 (2026-11-15 structure pass, 2026-11-16 star
 * A/B): the style menu is a flat six-group catalogue and starring a style does
 * *not* change it. There is no hoisted "favorites" group — the star only flips
 * between ☆ and ★ in place, the row count stayed 84 before and after starring,
 * and the style name never moves. The toolbar quick-style row is what reflects
 * the favourites instead (see `toolbarQuickChartStyles`).
 *
 * The signature keeps the `favorites` parameter so existing callers and tests
 * stay source-compatible; it is intentionally ignored when building groups.
 */
export function chartStyleMenuGroups(
  favorites: readonly string[] = [],
): readonly (readonly ChartChartStyle[])[] {
  void favorites;
  return CHART_STYLE_MENU_GROUPS;
}

/**
 * Styles that get a one-click button on the toolbar, including the active style.
 *
 * TradingView keeps favourite shortcuts in catalog order; the active style is
 * merged separately so it stays available whether or not it is starred. If it
 * is the only style, its glyph is rendered by the menu trigger; siblings are
 * rendered as separate quick buttons.
 *
 * Catalog order (not click order) matches `favoriteChartStyles`, so starring
 * another style adds a shortcut without reordering existing ones.
 */
export function toolbarQuickChartStyles(
  favorites: readonly string[],
  currentStyle: ChartChartStyle,
): ChartChartStyle[] {
  const marked = new Set(favoriteChartStyles(favorites));
  marked.add(currentStyle);
  return allChartStyles().filter((id) => marked.has(id));
}

/**
 * Whether the toolbar should render a quick-style control for the current
 * style. A lone style is rendered by the menu trigger; siblings create the
 * separate quick-style row.
 */
export function hasToolbarQuickChartStyles(
  favorites: readonly string[],
  currentStyle: ChartChartStyle,
): boolean {
  return toolbarQuickChartStyles(favorites, currentStyle).length > 0;
}

/** TV only shows the style-menu chevron when the quick-style row has siblings. */
export function hasToolbarChartStyleMenuChevron(
  favorites: readonly string[],
  currentStyle: ChartChartStyle,
): boolean {
  return toolbarQuickChartStyles(favorites, currentStyle).length >= 2;
}

/**
 * Sanitize persisted favourites: keep only known style ids, drop duplicates,
 * keep first-occurrence order. Unknown ids are ignored so an old payload can
 * never inject a value outside the persisted union.
 */
export function parseChartStyleFavorites(raw: unknown): ChartChartStyle[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ChartChartStyle[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || seen.has(item)) continue;
    if (!CHART_STYLE_MENU_GROUPS.some((group) => group.includes(item as ChartChartStyle))) {
      continue;
    }
    seen.add(item);
    out.push(item as ChartChartStyle);
  }
  return out;
}
