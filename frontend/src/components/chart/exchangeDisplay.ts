import type { MarketProvider } from "@/types";

/** Return a clean display symbol while preserving provider-specific contract suffixes. */
export function formatCleanSymbol(rawSymbol: string, providerSymbol?: string): string {
  if (providerSymbol && providerSymbol.trim()) return providerSymbol.trim();
  const trimmed = (rawSymbol || "").trim();
  return trimmed.includes(":") ? trimmed.split(":")[1] || trimmed : trimmed;
}

/** Normalize known providers and retain broker-supplied names for unknown providers. */
export function cleanExchangeName(
  exchange?: string,
  provider?: MarketProvider | string,
): string {
  const normalizedProvider = (provider || "").toLowerCase();
  const normalizedExchange = (exchange || "").trim();
  if (normalizedProvider === "binance" || normalizedExchange.toLowerCase().includes("binance")) return "Binance";
  if (normalizedProvider === "bybit" || normalizedExchange.toLowerCase().includes("bybit")) return "Bybit";
  if (normalizedProvider === "okx" || normalizedExchange.toLowerCase().includes("okx")) return "OKX";
  if (normalizedProvider === "bitget" || normalizedExchange.toLowerCase().includes("bitget")) return "Bitget";
  if (normalizedProvider === "gate" || normalizedExchange.toLowerCase().includes("gate")) return "Gate";
  if (normalizedProvider === "mt5" || normalizedExchange.toLowerCase().includes("mt5")) return "MT5";
  if (normalizedProvider === "oanda" || normalizedExchange.toLowerCase().includes("oanda")) return "OANDA";
  if (normalizedProvider === "twelvedata") return "TwelveData";
  return normalizedExchange || "Exchange";
}
