import type { Timeframe, TimeframeUnit } from "@/types";
import type { TimeRangeShortcut } from "@/services/api/resources/timeNavigationApi";
import { parseTimeframe } from "../../types/timeframe";

/**
 * Local shape check.
 *
 * Importing `isTimeframe` from `@/types` would make this edge a *runtime*
 * import, and the unit-test build emits plain CommonJS without an `@/`
 * resolver — the module would fail to load under `node --test`. Keeping the
 * check local keeps the dependency type-only, which the compiler erases.
 * The pattern must stay in sync with `parseTimeframe` in `src/types/timeframe.ts`.
 */
const TIMEFRAME_SHAPE = /^([1-9]\d*)[smHDWMt]$/;

/**
 * Same grammar as {@link TIMEFRAME_SHAPE}, with the unit captured.
 *
 * The menu needs to render a label for an interval that is not in the catalog
 * (for example, a seven-minute interval). The unit is the only thing missing from the shape
 * check above, and a second regex keeps both uses independent.
 */
const TIMEFRAME_PARTS = /^([1-9]\d*)([smHDWMt])$/;

/**
 * Shape check with a safe-integer bound.
 *
 * The unit-test build cannot resolve `@/types` at runtime, so this stays local
 * rather than importing `isTimeframe`. It must reject exactly what
 * `parseTimeframe` rejects: the regex alone would accept a width beyond
 * `Number.MAX_SAFE_INTEGER`, whose derived seconds are silently imprecise.
 */
function isTimeframeShape(value: string): value is Timeframe {
  const match = TIMEFRAME_SHAPE.exec(value);
  return match !== null && Number.isSafeInteger(Number(match[1]));
}

export type TimeframeMenuItem = {
  label: string;
  timeframe?: Timeframe;
  /**
   * The width is well-formed but the active data source cannot serve it.
   *
   * Separate from a missing `timeframe` on purpose: TICKS / SECONDS / RANGE rows
   * have no representable width in our grammar, while `3 months` has one and is
   * simply absent from the MT5 feed. Both render greyed with the "(no data)"
   * suffix, but only the latter can ever light up when a provider gains support.
   */
  noData?: boolean;
};

export type TimeframeMenuGroup = {
  label: string;
  items: TimeframeMenuItem[];
  /**
   * True for the trailing group that lists user-added intervals.
   *
   * The group is not part of {@link TIMEFRAME_MENU_GROUPS} because its contents
   * only exist once the user adds something; renderers use the flag to build a
   * label from the interval width instead of looking up a catalog string, and
   * to show a delete affordance instead of a favourite star.
   */
  custom?: boolean;
};

export type CustomIntervalType =
  | "seconds"
  | "minutes"
  | "hours"
  | "days"
  | "weeks"
  | "months"
  | "range";

const ZH_TIMEFRAME_LABELS: Readonly<Record<string, string>> = {
  "Select interval": "选择时间周期",
  "Select interval (type a number or press ,)": "选择时间周期（输入数字或按逗号）",
  "Add custom interval": "添加自定义周期",
  "Close": "关闭",
  "Type": "类型",
  "Interval": "间隔",
  "Cancel": "取消",
  "Add": "添加",
  "minutes": "分钟",
  "hours": "小时",
  "days": "天",
  "weeks": "周",
  "months": "月",
  "range": "区间",
  "Remove from favorite intervals": "从常用周期移除",
  "Add to favorite intervals": "加入常用周期",
  "Add custom interval...": "添加自定义周期…",
  "No data source for this interval": "此周期没有数据源",
  /** Suffix appended to a row the active data source cannot serve. */
  NO_DATA_SUFFIX: "（无数据）",
  CUSTOM: "自定义",
  "Delete custom interval": "删除自定义周期",
  // Group headers below are TradingView's own zh strings, captured from the
  // 2026-11-15 interval-menu dump (evidence/a1-interval-menu-full.json):
  // Ticks / seconds / minutes / hours / days / range. The previous "TICKS" and
  // "days / weeks / months" variants were invented and did not match the client.
  TICKS: "Ticks",
  SECONDS: "秒",
  MINUTES: "分",
  HOURS: "小时",
  DAYS: "天",
  RANGE: "范围",
  "1 tick": "1T",
  "10 ticks": "10T",
  "100 ticks": "100T",
  "1000 ticks": "1000T",
  "1 range": "1等级",
  "10 ranges": "10等级",
  "100 ranges": "100等级",
  "1000 ranges": "1000等级",
  "1 second": "1 秒（无数据源）",
  "5 seconds": "5 秒（无数据源）",
  "10 seconds": "10 秒（无数据源）",
  "15 seconds": "15 秒（无数据源）",
  "30 seconds": "30 秒（无数据源）",
  "45 seconds": "45 秒（无数据源）",
  "1 minute": "1 分钟",
  "2 minutes": "2 分钟",
  "3 minutes": "3 分钟",
  "5 minutes": "5 分钟",
  "10 minutes": "10 分钟",
  "15 minutes": "15 分钟",
  "30 minutes": "30 分钟",
  "45 minutes": "45 分钟",
  "1 hour": "1 小时",
  "2 hours": "2 小时",
  "3 hours": "3 小时",
  "4 hours": "4 小时",
  "1 day": "1 天",
  "1 week": "1 周",
  "1 month": "1 月",
  "3 months": "3 个月",
  "6 months": "6 个月",
  "12 months": "12 个月",
};

export function timeframeMenuLabel(
  label: string,
  language: string,
): string {
  return language.startsWith("zh") ? ZH_TIMEFRAME_LABELS[label] ?? label : label;
}

export const TIMEFRAME_FAVORITES_KEY = "tv:favoriteTimeframes";
export const TIMEFRAME_FAVORITES_MIGRATION_KEY =
  "tv:favoriteTimeframes.tv-day-migration";
export const DEFAULT_FAVORITE_TIMEFRAMES: Timeframe[] = ["1m", "5m", "15m", "1D"];

/**
 * Upgrade the pre-TradingView-parity default exactly once.
 *
 * Older builds persisted their initial 1m / 5m / 15m set before this migration
 * marker existed. Only that first read adds the TV day chip. Once the caller
 * writes the marker, later edits to the favourites remain authoritative.
 */
export function migrateLegacyDefaultFavorites(
  values: readonly string[],
  migrationApplied: boolean,
): Timeframe[] {
  const normalized = normalizeFavoriteTimeframes(values);
  if (migrationApplied) return normalized;
  return normalized.length === 3 &&
    normalized[0] === "1m" &&
    normalized[1] === "5m" &&
    normalized[2] === "15m"
    ? [...DEFAULT_FAVORITE_TIMEFRAMES]
    : normalized;
}
export const CUSTOM_INTERVAL_TYPES: CustomIntervalType[] = [
  "seconds",
  "minutes",
  "hours",
  "days",
  "weeks",
  "months",
  "range",
];

export const TIMEFRAME_MENU_GROUPS: TimeframeMenuGroup[] = [
  {
    label: "TICKS",
    // Disabled placeholders: the current MT5 bridge exposes only live tick
    // snapshots (symbol_info_tick), has no historical tick API, and its README
    // forbids synthesizing chart candles from ticks. Row labels and the group
    // header are TradingView's own, captured 2026-11-15.
    // Source: backend/bridge/mt5_stream/README.md:146-147 and
    // src/services/market-data/MarketDataService.ts:41-48.
    items: [
      { label: "1 tick", noData: true },
      { label: "10 ticks", noData: true },
      { label: "100 ticks", noData: true },
      { label: "1000 ticks", noData: true },
    ],
  },
  {
    label: "SECONDS",
    // Disabled placeholders: the current MT5 bridge's finest native period is
    // 1m, and aggregation only works from finer to coarser —
    // deriveAggregationPlan skips targets whose seconds are <= the 1m/5m base.
    // The bridge also explicitly forbids using ticks to synthesize candles, so
    // there is no seconds data source.
    // Source: src/types/timeframe.ts deriveAggregationPlan and
    // backend/bridge/mt5_stream/README.md:146-147.
    items: [
      { label: "1 second", noData: true },
      { label: "5 seconds", noData: true },
      { label: "10 seconds", noData: true },
      { label: "15 seconds", noData: true },
      { label: "30 seconds", noData: true },
      { label: "45 seconds", noData: true },
    ],
  },
  {
    label: "MINUTES",
    // TradingView Desktop 3.5 does not list 2 or 10 minutes in its default
    // interval menu (re-confirmed on the 2026-11-15 capture); both stay
    // available as user-added custom intervals via `customIntervalToTimeframe`.
    items: [
      { label: "1 minute", timeframe: "1m" },
      { label: "3 minutes", timeframe: "3m" },
      { label: "5 minutes", timeframe: "5m" },
      { label: "15 minutes", timeframe: "15m" },
      { label: "30 minutes", timeframe: "30m" },
      { label: "45 minutes", timeframe: "45m" },
    ],
  },
  {
    label: "HOURS",
    items: [
      { label: "1 hour", timeframe: "1H" },
      { label: "2 hours", timeframe: "2H" },
      { label: "3 hours", timeframe: "3H" },
      { label: "4 hours", timeframe: "4H" },
    ],
  },
  {
    label: "DAYS",
    items: [
      { label: "1 day", timeframe: "1D" },
      { label: "1 week", timeframe: "1W" },
      { label: "1 month", timeframe: "1M" },
      // TV lists 3 / 6 / 12 months and MT5 can serve them: `1M` is a native
      // period (TIMEFRAME_MN1), and these three aggregate from it by calendar
      // month, not by fixed 90/180/365-day buckets — see
      // services/market-data/calendarMonthAggregation.ts. They are therefore
      // real, selectable rows, not greyed placeholders.
      { label: "3 months", timeframe: "3M" },
      { label: "6 months", timeframe: "6M" },
      { label: "12 months", timeframe: "12M" },
    ],
  },
  {
    label: "RANGE",
    // TradingView's 7th interval group, captured 2026-11-15. "Range" bars are
    // not time-based at all (a bar closes after a price-range threshold), which
    // our bar pipeline has no representation for — there is no width to parse
    // and no provider endpoint. Rows stay visible and greyed so the menu matches
    // the reference layout instead of hiding a whole group.
    items: [
      { label: "1 range", noData: true },
      { label: "10 ranges", noData: true },
      { label: "100 ranges", noData: true },
      { label: "1000 ranges", noData: true },
    ],
  },
];

const TIMEFRAME_ORDER = new Map<Timeframe, number>();
for (const group of TIMEFRAME_MENU_GROUPS) {
  for (const item of group.items) {
    if (item.timeframe && !TIMEFRAME_ORDER.has(item.timeframe)) {
      TIMEFRAME_ORDER.set(item.timeframe, TIMEFRAME_ORDER.size);
    }
  }
}

/**
 * Which interval groups start collapsed.
 *
 * This is a local UI rule, not a claim about TradingView: a group where the data
 * source serves nothing is not worth the space, so it starts folded — the rows
 * are still reachable by expanding the header, which is what keeps a missing
 * provider a visible gap instead of a silent omission. TradingView itself shows
 * all seven groups expanded because its feed serves them; the fold is ours.
 *
 * A group expands automatically as soon as any row gains a data source, so this
 * must stay derived from `timeframeSupportsData`, not from a hand-kept list.
 */
export function initiallyCollapsedTimeframeGroups(): string[] {
  return TIMEFRAME_MENU_GROUPS.filter((group) =>
    group.items.every((item) => !timeframeSupportsData(item)),
  ).map((group) => group.label);
}

/**
 * Whether a menu row can be requested from the active data source.
 *
 * A row needs both a representable width and a provider that serves it; the
 * `noData` flag marks widths that parse but are absent from the feed (3/6/12
 * months). Single definition so the menu, the disabled state and the fold rule
 * cannot disagree.
 */
export function timeframeSupportsData(item: TimeframeMenuItem): boolean {
  return Boolean(item.timeframe) && item.noData !== true;
}

export function isSupportedTimeframe(value: string): value is Timeframe {
  return TIMEFRAME_ORDER.has(value as Timeframe);
}

/**
 * Menu label for a row, with the "(no data)" suffix the user asked for.
 *
 * The suffix is applied at render time rather than baked into
 * {@link TIMEFRAME_MENU_GROUPS} so a row that gains a provider only has to flip
 * `noData` — the catalogue keeps one label per width instead of two variants.
 */
export function timeframeMenuRowLabel(
  item: TimeframeMenuItem,
  language: string,
  fromCatalog: boolean,
): string {
  const base =
    !fromCatalog && item.timeframe
      ? timeframeWidthLabel(item.timeframe, language)
      : timeframeMenuLabel(item.label, language);
  if (!item.noData) return base;
  return language.startsWith("zh")
    ? `${base}${timeframeMenuLabel("NO_DATA_SUFFIX", language)}`
    : `${base} — no data source`;
}

export function timeframeShortLabel(timeframe: Timeframe, language = "en"): string {
  if (!language.startsWith("zh")) return timeframe;
  const match = TIMEFRAME_PARTS.exec(timeframe);
  if (!match) return timeframe;
  const amount = match[1];
  const unit = match[2] as TimeframeUnit;
  if (unit === "t") return `${amount}T`;
  const units: Record<TimeframeUnit, string> = {
    s: "秒", m: "分", H: "小时", D: "天", W: "周", M: "月", t: "笔",
  };
  if (amount === "1" && (unit === "D" || unit === "W" || unit === "M")) {
    return units[unit];
  }
  return `${amount}${units[unit]}`;
}

const ZH_TIME_RANGE_SHORTCUT_LABELS: Readonly<
  Record<TimeRangeShortcut, string>
> = {
  "1D": "1天",
  "5D": "5天",
  "1M": "1个月",
  "3M": "3个月",
  "6M": "6个月",
  YTD: "YTD",
  "1Y": "1年",
  "5Y": "5年",
  All: "全部",
};

/**
 * Bottom time-range button label.
 *
 * TradingView uses the full range name here rather than the compact interval
 * grammar used by the toolbar chips: `1 day`, `5 days`, `1 month`, `All`. Keeping this
 * separate prevents the bottom toolbar from turning `All` into `All months`.
 */
export function timeRangeShortLabel(
  shortcut: TimeRangeShortcut,
  language = "en",
): string {
  return language.startsWith("zh")
    ? ZH_TIME_RANGE_SHORTCUT_LABELS[shortcut]
    : shortcut;
}

/** Group header for user-added intervals; translated through the label map. */
export const CUSTOM_TIMEFRAME_GROUP_LABEL = "CUSTOM";

/**
 * Words used to name an interval that is not in the catalog.
 *
 * Catalog entries carry their own English label ("10 minutes" does not exist in
 * the catalog, so there is nothing to look up). Because a custom interval can be
 * any width, the label has to be derived from the parsed value instead.
 */
const TIMEFRAME_UNIT_WORDS: Record<TimeframeUnit, { en: string; zh: string }> = {
  s: { en: "second", zh: "秒" },
  m: { en: "minute", zh: "分钟" },
  H: { en: "hour", zh: "小时" },
  D: { en: "day", zh: "天" },
  W: { en: "week", zh: "周" },
  M: { en: "month", zh: "个月" },
  t: { en: "tick", zh: "tick" },
};

/**
 * Human label for any interval width.
 *
 * The catalog path goes through {@link timeframeMenuLabel} and its fixed string
 * table; this is the fallback for widths that were never catalogued. For zh locales,
 * the fallback follows the catalog's number-plus-unit form, so a custom row
 * sits beside a built-in row naturally.
 */
export function timeframeWidthLabel(timeframe: Timeframe, language: string): string {
  const match = TIMEFRAME_PARTS.exec(timeframe);
  if (!match) return timeframe;
  const width = Number(match[1]);
  const unit = match[2] as TimeframeUnit;
  const words = TIMEFRAME_UNIT_WORDS[unit];
  if (language.startsWith("zh")) return `${width} ${words.zh}`;
  const plural = width === 1 ? "" : "s";
  return `${width} ${words.en}${plural}`;
}

/**
 * Catalog intervals as a set, rebuilt from the static menu groups.
 *
 * Kept as a function rather than a module constant so a caller cannot mutate a
 * shared set, and so the "is this a catalog entry" question has exactly one
 * definition (the menu groups) instead of a second hand-maintained list.
 *
 * Only rows the data source can actually serve count. 3 / 6 / 12 months are
 * listed in the menu — TradingView shows them — but they are marked `noData`,
 * and treating them as catalog entries would both break the
 * `DEFAULT_TIMEFRAMES` invariant and silently stop them being derived from
 * lower bars if a provider ever gains support for them.
 */
export function catalogTimeframes(): Set<Timeframe> {
  const catalog = new Set<Timeframe>();
  for (const group of TIMEFRAME_MENU_GROUPS) {
    for (const item of group.items) {
      if (item.timeframe && timeframeSupportsData(item)) catalog.add(item.timeframe);
    }
  }
  return catalog;
}

/**
 * Favourited intervals that are not catalog entries.
 *
 * This is what the toolbar's "add custom interval" flow actually persists: the
 * new width is starred, so it lands in the same favourite list as the built-ins
 * and survives a reload through `tv:favoriteTimeframes` + the backend
 * `/settings/chart/favorite-timeframes` document. Deriving the menu from that
 * single source keeps the menu, the toolbar and the persisted state in sync —
 * a separate "custom intervals" store could drift from all three.
 */
export function customFavoriteTimeframes(
  favorites: readonly string[],
): Timeframe[] {
  const catalog = catalogTimeframes();
  return normalizeFavoriteTimeframes(favorites).filter(
    (timeframe) => !catalog.has(timeframe),
  );
}

/**
 * Menu groups for a given favourite set.
 *
 * Catalog groups come first, unchanged; user-added widths get their own group
 * at the bottom. TradingView Desktop 3.4.1 is not a reference for this layout:
 * its "add custom interval" entry is gated behind a paid plan (a Basic account
 * gets an upgrade wall instead of a new row — captured 2026-10-25), so the
 * client never showed where an added width would land. Keeping the added
 * widths in a separate, clearly-labelled group is the only representation that
 * does not pretend to be a captured TV behaviour.
 */
export function timeframeMenuGroups(
  favorites: readonly string[] = [],
): TimeframeMenuGroup[] {
  const custom = customFavoriteTimeframes(favorites);
  if (custom.length === 0) return TIMEFRAME_MENU_GROUPS;
  return [
    ...TIMEFRAME_MENU_GROUPS,
    {
      label: CUSTOM_TIMEFRAME_GROUP_LABEL,
      custom: true,
      items: custom.map((timeframe) => ({
        // Renderers replace this with `timeframeWidthLabel` for the active
        // language; the English string keeps the model language-independent.
        label: timeframeWidthLabel(timeframe, "en"),
        timeframe,
      })),
    },
  ];
}

/**
 * Turn a typed custom interval into a timeframe.
 *
 * This used to be a hard-coded allow-list of the 15 catalog values, so typing
 * "7" under minutes silently did nothing — the dialog looked functional but
 * could only ever return an interval that was already in the toolbar. Any
 * positive integer is now accepted, because a 7-minute bar is perfectly
 * representable: seven 1-minute bars aggregate into it. Whether a provider can
 * serve the width directly is a data-source question, not a type question.
 */
export function customIntervalToTimeframe(
  type: CustomIntervalType,
  interval: string,
): Timeframe | null {
  // Validate the literal digits before `Number` sees them. `Number("1e3")` is
  // 1000 and `Number("0x10")` is 16, so coercing first let those through as
  // "1000m" / "16m" — intervals the user never typed.
  const trimmed = interval.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value <= 0) return null;

  const suffix: Record<CustomIntervalType, TimeframeUnit | null> = {
    seconds: "s",
    minutes: "m",
    hours: "H",
    days: "D",
    weeks: "W",
    months: "M",
    range: null,
  };
  const unit = suffix[type];
  if (!unit) return null;

  const candidate = `${value}${unit}`;
  return isTimeframeShape(candidate) ? candidate : null;
}

/**
 * Resolve TradingView-style quick interval input.
 *
 * Bare numbers are minutes, while H/D/W/M select hours, days, weeks, and
 * months. Minute aliases for the supported higher intervals let users type
 * familiar values such as 60 or 240 without exposing unsupported custom bars.
 */
export function resolveTimeframeShortcut(value: string): Timeframe | null {
  const match = value.trim().match(/^(\d+)([mMhHdDwW]?)$/);
  if (!match) return null;

  const amount = Number(match[1]);
  if (!Number.isInteger(amount) || amount <= 0) return null;

  const unit = match[2];
  if (unit === "M") return customIntervalToTimeframe("months", String(amount));

  switch (unit.toLowerCase()) {
    case "":
    case "m": {
      // Minute aliases win over the raw width so "60" still resolves to "1H":
      // providers key their bars by the canonical unit, and a "60m" request
      // would otherwise ask the backend for an interval it does not serve.
      const minuteAliases: Record<number, Timeframe> = {
        60: "1H",
        120: "2H",
        180: "3H",
        240: "4H",
        1440: "1D",
      };
      return (
        minuteAliases[amount] ??
        customIntervalToTimeframe("minutes", String(amount)) ??
        null
      );
    }
    case "h":
      return customIntervalToTimeframe("hours", String(amount));
    case "d":
      return customIntervalToTimeframe("days", String(amount));
    case "w":
      return customIntervalToTimeframe("weeks", String(amount));
    default:
      return null;
  }
}

/**
 * Order catalog intervals first, in catalog order, then custom widths.
 *
 * `?? 0` used to sort unknown widths *ahead* of everything, which put a freshly
 * added "7m" at the far left of the toolbar instead of after the built-ins.
 */
function byTimeframeOrder(a: Timeframe, b: Timeframe): number {
  const rank = (value: Timeframe) =>
    TIMEFRAME_ORDER.get(value) ?? Number.MAX_SAFE_INTEGER;
  return rank(a) - rank(b);
}

export function normalizeFavoriteTimeframes(
  values: readonly string[],
): Timeframe[] {
  const unique = new Set<Timeframe>();
  for (const value of values) {
    // Any well-formed width is a legal favourite. The catalog only decides
    // ordering — filtering by it here silently dropped every custom interval,
    // so adding "7m" appeared to work and then vanished on the next render.
    if (isTimeframeShape(value)) unique.add(value);
  }
  return [...unique].sort(byTimeframeOrder);
}

export function toggleFavoriteTimeframe(
  values: readonly string[],
  timeframe: Timeframe,
): Timeframe[] {
  const next = new Set(normalizeFavoriteTimeframes(values));
  if (next.has(timeframe)) next.delete(timeframe);
  else next.add(timeframe);
  return [...next].sort(byTimeframeOrder);
}

export function addFavoriteTimeframe(
  values: readonly string[],
  timeframe: Timeframe,
): Timeframe[] {
  return [...new Set([...normalizeFavoriteTimeframes(values), timeframe])].sort(
    byTimeframeOrder,
  );
}

export function visibleToolbarTimeframes(
  favorites: readonly string[],
  active: Timeframe,
): Timeframe[] {
  const visible = normalizeFavoriteTimeframes(favorites);
  if (!visible.includes(active)) visible.push(active);
  const units = "tsmHDWM";
  return visible.sort((a, b) => {
    const first = parseTimeframe(a);
    const second = parseTimeframe(b);
    if (!first) return second ? 1 : 0;
    if (!second) return -1;
    return units.indexOf(first.unit) - units.indexOf(second.unit) || first.value - second.value;
  });
}
