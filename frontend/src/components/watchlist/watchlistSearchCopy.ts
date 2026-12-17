import type { AppLanguage } from "@/i18n/localization";
import { WATCHLIST_COPY } from "./watchlistDetailsCopy";
import type { CategoryKey } from "./watchlistSearchModel";

export function categoryLabel(key: CategoryKey, language: AppLanguage): string {
  const copy = WATCHLIST_COPY[language];
  const labels: Record<CategoryKey, string> = {
    all: copy.searchCategoryAll,
    stocks: copy.searchCategoryStocks,
    forex: copy.searchCategoryForex,
    crypto: copy.searchCategoryCrypto,
    indices: copy.searchCategoryIndices,
    commodities: copy.searchCategoryCommodities,
  };
  return labels[key];
}

export function assetBadge(assetClass: string, language: AppLanguage): string {
  const copy = WATCHLIST_COPY[language];
  if (assetClass === "crypto") return copy.assetCrypto;
  if (assetClass === "forex") return copy.assetForex;
  if (assetClass === "metal") return copy.assetMetal;
  if (assetClass === "index") return copy.assetIndex;
  if (assetClass === "stock") return copy.assetStock;
  if (assetClass === "commodity") return copy.assetCommodity;
  return copy.unknown;
}
