export type PublicSpotProvider = "binance" | "bybit" | "okx" | "bitget" | "gate";

export interface PublicSpotQuery {
  provider: PublicSpotProvider;
  providerSymbol: string;
  id: string;
  label: string;
}

export function publicSpotFromQuery(query: string): PublicSpotQuery | null {
  const value = query.trim().toUpperCase();
  const match = value.match(/^([A-Z]+):([A-Z0-9_-]{3,30})$/);
  const labels: Record<PublicSpotProvider, string> = {
    binance: "Binance Spot",
    bybit: "Bybit Spot",
    okx: "OKX Spot",
    bitget: "Bitget Spot",
    gate: "Gate Spot",
  };
  const providers: Record<string, PublicSpotProvider> = {
    BINANCE: "binance",
    BYBIT: "bybit",
    OKX: "okx",
    BITGET: "bitget",
    GATE: "gate",
  };
  const provider = match ? providers[match[1]] : "binance";
  if (!provider) return null;
  let providerSymbol = (match ? match[2] : value).replace(/\s+/g, "");
  if (provider !== "gate" && providerSymbol.includes("_")) return null;
  if (provider === "gate") {
    const quote = ["USDT", "USDC", "BUSD", "TUSD", "USD", "BTC", "ETH", "BNB", "EUR", "TRY"].find((asset) =>
      providerSymbol.endsWith(asset),
    );
    if (quote && !providerSymbol.includes("_")) {
      const base = providerSymbol.slice(0, -quote.length).replace(/[-_]+$/, "");
      if (base) providerSymbol = `${base}_${quote}`;
    }
  }
  if (provider === "okx" && !providerSymbol.includes("-")) {
    const quote = ["USDT", "USDC", "USD", "BTC", "ETH", "EUR"].find((asset) =>
      providerSymbol.endsWith(asset),
    );
    if (quote) providerSymbol = `${providerSymbol.slice(0, -quote.length)}-${quote}`;
  }
  const validFormat = provider === "gate" ? /^[A-Z0-9_-]{3,30}$/ : /^[A-Z0-9-]{3,30}$/;
  if (!validFormat.test(providerSymbol) || /^\d+$/.test(providerSymbol) || providerSymbol === "SPOT") return null;
  return { provider, providerSymbol, id: `${provider.toUpperCase()}:${providerSymbol}`, label: labels[provider] };
}
