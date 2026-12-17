import { WATCHLIST_COPY } from "./watchlistDetailsCopy";

export type MainTab = "overview" | "earnings" | "dividends" | "news";
export type GroupTab =
  | "price"
  | "financials"
  | "performance"
  | "risk"
  | "technicals";

export type AdvancedWatchlistCopy =
  (typeof WATCHLIST_COPY)[keyof typeof WATCHLIST_COPY];

export const MAIN_TABS: readonly MainTab[] = [
  "overview",
  "earnings",
  "dividends",
  "news",
];

export const GROUP_TABS: readonly GroupTab[] = [
  "price",
  "financials",
  "performance",
  "risk",
  "technicals",
];

export const GRID_TEMPLATE = "minmax(0,1fr) repeat(5, 130px)";

export function mainTabLabel(
  tab: MainTab,
  copy: AdvancedWatchlistCopy,
): string {
  const labels: Record<MainTab, string> = {
    overview: copy.advancedTabOverview,
    earnings: copy.advancedTabEarnings,
    dividends: copy.advancedTabDividends,
    news: copy.advancedTabNews,
  };
  return labels[tab];
}

export function groupTabLabel(
  tab: GroupTab,
  copy: AdvancedWatchlistCopy,
): string {
  const labels: Record<GroupTab, string> = {
    price: copy.advancedGroupPrice,
    financials: copy.advancedGroupFinancials,
    performance: copy.advancedGroupPerformance,
    risk: copy.advancedGroupRisk,
    technicals: copy.advancedGroupTechnicals,
  };
  return labels[tab];
}

export function columnHeaders(
  groupTab: GroupTab,
  copy: AdvancedWatchlistCopy,
): string[] {
  switch (groupTab) {
    case "price":
      return [
        copy.columnLast,
        copy.advancedColumnChgPct,
        copy.columnChange,
        copy.columnVolume,
        copy.advancedColumnMarketCap,
      ];
    case "financials":
      return [
        copy.columnLast,
        copy.advancedColumnChgPct,
        copy.columnVolume,
        copy.advancedColumnMarketCap,
        copy.advancedColumnBidAsk,
      ];
    case "performance":
      return [
        copy.advancedGroupColumnChange,
        copy.advancedColumnChgPct,
        copy.advancedColumnRange,
        copy.advancedColumnOpenHighLow,
        copy.advancedColumnPrevClose,
      ];
    case "risk":
      return [
        copy.advancedGroupColumnVolatility,
        copy.advancedColumnRange,
        copy.advancedColumnOpenHighLow,
        copy.columnVolume,
        copy.advancedColumnBidAsk,
      ];
    case "technicals":
      return [
        copy.advancedGroupColumnTrend,
        copy.advancedGroupColumnMomentum,
        copy.columnLast,
        copy.columnChange,
        copy.advancedColumnChgPct,
      ];
  }
}
