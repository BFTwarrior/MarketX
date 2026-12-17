export type CategoryKey =
  | "all"
  | "stocks"
  | "forex"
  | "crypto"
  | "indices"
  | "commodities";

export interface SearchableWatchlistSymbol {
  id: string;
  name: string;
  exchange: string;
  assetClass: string;
}

export const CATEGORY_KEYS: readonly CategoryKey[] = [
  "all",
  "stocks",
  "forex",
  "crypto",
  "indices",
  "commodities",
];

export type CategoryCounts = Record<CategoryKey, number>;

export function countCategories(
  available: readonly SearchableWatchlistSymbol[],
): CategoryCounts {
  const counts: CategoryCounts = {
    all: available.length,
    stocks: 0,
    forex: 0,
    crypto: 0,
    indices: 0,
    commodities: 0,
  };
  for (const symbol of available) {
    if (symbol.assetClass === "stock") counts.stocks += 1;
    else if (symbol.assetClass === "forex") counts.forex += 1;
    else if (symbol.assetClass === "crypto") counts.crypto += 1;
    else if (symbol.assetClass === "index") counts.indices += 1;
    else if (symbol.assetClass === "commodity" || symbol.assetClass === "metal") {
      counts.commodities += 1;
    }
  }
  return counts;
}

function matchesCategory(symbol: SearchableWatchlistSymbol, category: CategoryKey) {
  if (category === "all") return true;
  if (category === "stocks") return symbol.assetClass === "stock";
  if (category === "forex") return symbol.assetClass === "forex";
  if (category === "crypto") return symbol.assetClass === "crypto";
  if (category === "indices") return symbol.assetClass === "index";
  return symbol.assetClass === "commodity" || symbol.assetClass === "metal";
}

export function filterSearchResults<T extends SearchableWatchlistSymbol>(
  available: readonly T[],
  category: CategoryKey,
  query: string,
): T[] {
  const normalized = query.trim().toLowerCase();
  return available
    .filter((symbol) => {
      if (!matchesCategory(symbol, category)) return false;
      if (!normalized) return true;
      return (
        symbol.id.toLowerCase().includes(normalized) ||
        symbol.name.toLowerCase().includes(normalized) ||
        symbol.exchange.toLowerCase().includes(normalized)
      );
    })
    .slice(0, 200);
}
