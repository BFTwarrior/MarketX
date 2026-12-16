import type { Mt5Symbol } from "@/services/api/resources/mt5Api";
import type { AssetClass, MarketSymbol } from "@/types";

export function marketSymbolFromMt5(
  input: Mt5Symbol,
  streamable?: boolean,
): MarketSymbol {
  const rawName = input.name.trim();
  const id = rawName.toUpperCase();
  const base = normalizeCurrency(input.currency_base) ?? inferBase(id);
  const quote = normalizeCurrency(input.currency_profit) ?? inferQuote(id);
  const digits = Number.isFinite(input.digits) ? Math.max(input.digits, 0) : 5;
  const point =
    Number.isFinite(input.point) && input.point > 0
      ? input.point
      : 10 ** -digits;

  return {
    id,
    name: input.description?.trim() || formatSymbolName(id, base, quote),
    provider: "mt5",
    assetClass: inferAssetClass(input, base, quote),
    ...(/\bfutures?\b|期货|期貨/i.test(input.path ?? "")
      ? { futuresContract: /\d+!$/.test(rawName) ? "continuous" as const : "dated" as const }
      : {}),
    exchange: "MT5",
    base,
    quote,
    pricePrecision: digits,
    tickSize: point,
    providerSymbol: rawName,
    streamable: streamable ?? false,
  };
}

function normalizeCurrency(value?: string): string | undefined {
  const trimmed = value?.trim().toUpperCase();
  return trimmed || undefined;
}

function inferAssetClass(
  input: Mt5Symbol,
  base?: string,
  quote?: string,
): AssetClass {
  const text = `${input.path ?? ""} ${input.description ?? ""} ${input.name}`.toLowerCase();
  if (base === "XAU" || base === "XAG" || text.includes("metal")) return "metal";
  if (text.includes("crypto") || base === "BTC" || base === "ETH") return "crypto";
  if (
    text.includes("index") ||
    text.includes("indices") ||
    text.includes("indice")
  ) {
    return "index";
  }
  if (text.includes("stock") || text.includes("shares") || text.includes("equity")) {
    return "stock";
  }
  if (base && quote) return "forex";
  return "commodity";
}

function inferBase(symbol: string): string | undefined {
  return symbol.length >= 6 ? symbol.slice(0, 3) : undefined;
}

function inferQuote(symbol: string): string | undefined {
  return symbol.length >= 6 ? symbol.slice(3, 6) : undefined;
}

function formatSymbolName(
  symbol: string,
  base?: string,
  quote?: string,
): string {
  return base && quote ? `${base} / ${quote}` : symbol;
}
