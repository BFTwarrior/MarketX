import type { MarketSymbol } from "@/types";

export type SymbolSettingsKind = "stock" | "continuous" | "dated" | "spot";

export function symbolSettingsKind(
  market: Pick<MarketSymbol, "assetClass" | "futuresContract"> | undefined,
  symbol: string,
): SymbolSettingsKind {
  if (market?.futuresContract) return market.futuresContract;
  // A numbered continuous contract is distinct from a dated contract or a spot commodity.
  if (/\d+!$/.test(symbol)) return "continuous";
  if (market?.assetClass === "stock") return "stock";
  return "spot";
}
