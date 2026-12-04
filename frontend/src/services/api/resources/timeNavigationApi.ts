import type { Timeframe } from "@/types";
import { getJson, postJson } from "../client";

export type TimeRangeShortcut =
  | "1D"
  | "5D"
  | "1M"
  | "3M"
  | "6M"
  | "YTD"
  | "1Y"
  | "5Y"
  | "All";

export type TimeNavigationShortcut = {
  id: TimeRangeShortcut;
  /**
   * Width the backend suggests for this range. Metadata only.
   *
   * A range shortcut must never switch the timeframe the user picked (BUG-007):
   * doing so turned the daily chart into a 2H series, broke the fixed-daily
   * comparison workflow, and left the range buttons disabled while the replaced
   * series loaded. Nothing applies this value; it stays optional so a catalog
   * that omits it still parses.
   */
  timeframe?: Timeframe;
  tooltip: string;
};

export type TimeNavigationCatalog = {
  shortcuts: TimeNavigationShortcut[];
  goTo: {
    hotkey: { label: string; key: string; altKey: boolean };
    specificTimeTimeframes: string[];
  };
  /**
   * The backend-owned display timezone for the Exchange option. Candle and
   * drawing timestamps remain Unix seconds (UTC); this value only controls
   * how those timestamps are rendered by the chart UI.
   */
  timeZone?: {
    exchange: string;
    data: "UTC";
  };
};

export type TimeNavigationResolution = {
  shortcut: TimeRangeShortcut;
  /**
   * Always `null`. A range shortcut only moves the visible window; it never
   * changes the chart's timeframe (BUG-007). Typed as `null` on purpose so a
   * caller cannot apply a timeframe switch even by accident.
   */
  timeframe: null;
  tooltip: string;
  mode: "range" | "all";
  from?: number;
  to?: number;
};

export const DEFAULT_TIME_NAVIGATION_CATALOG: TimeNavigationCatalog = {
  shortcuts: [
    { id: "1D", timeframe: "1m", tooltip: "1 day" },
    { id: "5D", timeframe: "5m", tooltip: "5 days" },
    { id: "1M", timeframe: "30m", tooltip: "1 month" },
    { id: "3M", timeframe: "1H", tooltip: "3 months" },
    { id: "6M", timeframe: "2H", tooltip: "6 months" },
    { id: "YTD", timeframe: "1D", tooltip: "Year to date" },
    { id: "1Y", timeframe: "1D", tooltip: "1 year" },
    { id: "5Y", timeframe: "1W", tooltip: "5 years" },
    { id: "All", timeframe: "1M", tooltip: "All history" },
  ],
  goTo: { hotkey: { label: "Alt + G", key: "g", altKey: true }, specificTimeTimeframes: [] },
};

export function resolveTimeNavigationShortcutLocally(
  shortcut: TimeRangeShortcut,
  anchorTime: number,
): TimeNavigationResolution {
  const item = DEFAULT_TIME_NAVIGATION_CATALOG.shortcuts.find((entry) => entry.id === shortcut)!;
  if (shortcut === "All") {
    return { shortcut, timeframe: null, tooltip: item.tooltip, mode: "all" };
  }
  const end = new Date(anchorTime * 1000);
  const start = new Date(end);
  const subtractUtcMonths = (months: number) => {
    const day = start.getUTCDate();
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() - months);
    const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
    start.setUTCDate(Math.min(day, lastDay));
  };
  switch (shortcut) {
    case "1D": start.setUTCDate(start.getUTCDate() - 1); break;
    case "5D": start.setUTCDate(start.getUTCDate() - 5); break;
    case "1M": subtractUtcMonths(1); break;
    case "3M": subtractUtcMonths(3); break;
    case "6M": subtractUtcMonths(6); break;
    case "YTD": start.setUTCMonth(0, 1); start.setUTCHours(0, 0, 0, 0); break;
    case "1Y": subtractUtcMonths(12); break;
    case "5Y": subtractUtcMonths(60); break;
  }
  return {
    shortcut,
    timeframe: null,
    tooltip: item.tooltip,
    mode: "range",
    from: Math.floor(start.getTime() / 1000),
    to: anchorTime,
  };
}

export async function getTimeNavigationCatalog(): Promise<TimeNavigationCatalog> {
  try {
    const catalog = await getJson<TimeNavigationCatalog>("chart/time-navigation/shortcuts");
    return catalog.shortcuts?.length ? catalog : { ...DEFAULT_TIME_NAVIGATION_CATALOG, ...catalog, shortcuts: DEFAULT_TIME_NAVIGATION_CATALOG.shortcuts };
  } catch {
    return DEFAULT_TIME_NAVIGATION_CATALOG;
  }
}

export async function resolveTimeNavigationShortcut(
  shortcut: TimeRangeShortcut,
  anchorTime: number,
): Promise<TimeNavigationResolution> {
  try {
    return await postJson<TimeNavigationResolution>("chart/time-navigation/resolve", {
      shortcut,
      anchorTime,
    });
  } catch {
    return resolveTimeNavigationShortcutLocally(shortcut, anchorTime);
  }
}
