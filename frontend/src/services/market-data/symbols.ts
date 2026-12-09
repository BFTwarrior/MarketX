import type { Mt5Symbol } from "@/services/api/resources/mt5Api";
import type { AssetClass, MarketSymbol } from "@/types";

/** Public Binance Spot fallback symbol, available before catalog requests finish. */
export const BINANCE_BTCUSDT_PREVIEW: MarketSymbol = {
  id: "BINANCE:BTCUSDT",
  name: "Bitcoin / Tether · Binance Spot Preview",
  provider: "binance",
  assetClass: "crypto",
  exchange: "Binance Spot",
  base: "BTC",
  quote: "USDT",
  pricePrecision: 2,
  tickSize: 0.01,
  providerSymbol: "BTCUSDT",
  streamable: true,
};

const PUBLIC_SPOT_EXCHANGES = ["binance", "bybit", "okx", "bitget"] as const;
export type PublicSpotProvider = (typeof PUBLIC_SPOT_EXCHANGES)[number];

const EXCHANGE_LABELS: Record<PublicSpotProvider, string> = {
  binance: "Binance",
  bybit: "Bybit",
  okx: "OKX",
  bitget: "Bitget",
};

export function createInitialMarketSymbols(
  _isDevelopment: boolean,
): MarketSymbol[] {
  const previewSymbols = PUBLIC_SPOT_EXCHANGES
    .filter((provider) => provider !== "binance")
    .map((provider) => marketSymbolFromPublicSpot(
      provider,
      provider === "okx" ? "BTC-USDT" : "BTCUSDT",
      "BTC",
      "USDT",
      "0.01",
    ));
  return [{ ...BINANCE_BTCUSDT_PREVIEW }, ...previewSymbols];
}

/**
 * Runtime symbol registry. Public exchange pairs are namespaced so they cannot
 * shadow broker symbols such as the bare MT5 `BTCUSDT`.
 */
export const MARKET_SYMBOLS: MarketSymbol[] = createInitialMarketSymbols(
  process.env.NODE_ENV === "development",
);

let byId = new Map(
  MARKET_SYMBOLS.map((symbol) => [symbol.id.toUpperCase(), symbol]),
);

/**
 * Metadata-change subscription. `pricePrecision`/`tickSize` are filled
 * asynchronously from Binance's `exchangeInfo`; UI stores subscribe here so the
 * price axis, HUD and watchlist repaint once the real tick size is known.
 */
const metadataListeners = new Set<() => void>();

export function subscribeMarketSymbolMetadata(listener: () => void): () => void {
  metadataListeners.add(listener);
  return () => {
    metadataListeners.delete(listener);
  };
}

function notifyMarketSymbolMetadata(): void {
  for (const listener of [...metadataListeners]) {
    try {
      listener();
    } catch {
      // A broken subscriber must not block the others or the caller.
    }
  }
}

/** Normalise `BINANCE:dogeusdt` / `dogeusdt` to the provider symbol `DOGEUSDT`. */
export function binanceProviderSymbol(symbolId: string): string {
  return symbolId.trim().toUpperCase().replace(/^BINANCE:/, "");
}

/**
 * Build a Binance spot `MarketSymbol`. Spot prices use the exchange's real
 * `PRICE_FILTER.tickSize`; until `exchangeInfo` answers, the symbol carries the
 * historical 2-decimal fallback so nothing renders blank or NaN.
 */
export function marketSymbolFromBinanceSpot(providerSymbol: string): MarketSymbol {
  const ticker = binanceProviderSymbol(providerSymbol);
  const quote = BINANCE_QUOTE_ASSETS.find((asset) => ticker.endsWith(asset)) ?? "USDT";
  const base = ticker.slice(0, Math.max(0, ticker.length - quote.length)) || ticker;
  return {
    id: `BINANCE:${ticker}`,
    name: `${base} / ${quote} · Binance Spot`,
    provider: "binance",
    assetClass: "crypto",
    exchange: "Binance Spot",
    base,
    quote,
    pricePrecision: 2,
    tickSize: 0.01,
    providerSymbol: ticker,
    streamable: true,
  };
}

const BINANCE_QUOTE_ASSETS = [
  "USDT",
  "USDC",
  "FDUSD",
  "BUSD",
  "TUSD",
  "BTC",
  "ETH",
  "BNB",
  "EUR",
  "TRY",
];

/** Build a namespaced, public spot market symbol for one supported exchange. */
export function marketSymbolFromPublicSpot(
  provider: PublicSpotProvider,
  rawProviderSymbol: string,
  baseHint?: string,
  quoteHint?: string,
  rawTickSize?: string | number,
): MarketSymbol {
  const providerSymbol = rawProviderSymbol.trim().toUpperCase();
  if (provider === "binance") {
    const symbol = marketSymbolFromBinanceSpot(providerSymbol);
    const tickSize = Number(rawTickSize);
    if (!Number.isFinite(tickSize) || tickSize <= 0) return symbol;
    const precision = Math.min(12, Math.max(0, (String(rawTickSize).split(".")[1] ?? "").replace(/0+$/, "").length));
    const base = baseHint?.trim().toUpperCase() || symbol.base;
    const quote = quoteHint?.trim().toUpperCase() || symbol.quote;
    return {
      ...symbol,
      name: `${base} / ${quote} · Binance Spot`,
      base,
      quote,
      tickSize,
      pricePrecision: precision,
    };
  }

  const separated = providerSymbol.split("-");
  const quote = quoteHint?.trim().toUpperCase() ||
    (separated.length > 1 ? separated.at(-1) : BINANCE_QUOTE_ASSETS.find((asset) => providerSymbol.endsWith(asset))) ||
    "USDT";
  const base = baseHint?.trim().toUpperCase() ||
    (separated.length > 1 ? separated.slice(0, -1).join("-") : providerSymbol.slice(0, Math.max(0, providerSymbol.length - quote.length))) ||
    providerSymbol;
  const tickSize = Number(rawTickSize);
  const validTickSize = Number.isFinite(tickSize) && tickSize > 0 ? tickSize : 0.01;
  const pricePrecision = Math.min(
    12,
    Math.max(0, (String(rawTickSize ?? "0.01").split(".")[1] ?? "").replace(/0+$/, "").length),
  );
  const exchange = `${EXCHANGE_LABELS[provider]} Spot`;

  return {
    id: `${provider.toUpperCase()}:${providerSymbol}`,
    name: `${base} / ${quote} · ${exchange}`,
    provider,
    assetClass: "crypto",
    exchange,
    base,
    quote,
    pricePrecision,
    tickSize: validTickSize,
    providerSymbol,
    streamable: true,
  };
}

/** Register a typed public spot pair, even if exchange catalog loading failed. */
export function registerPublicSpotSymbol(
  provider: PublicSpotProvider,
  providerSymbol: string,
): MarketSymbol {
  const normalized = providerSymbol.trim().toUpperCase();
  const id = `${provider.toUpperCase()}:${normalized}`;
  const existing = byId.get(id);
  if (existing) return existing;
  const symbol = marketSymbolFromPublicSpot(provider, normalized);
  MARKET_SYMBOLS.push(symbol);
  byId.set(symbol.id.toUpperCase(), symbol);
  notifyMarketSymbolMetadata();
  return symbol;
}

/**
 * Register (or return) a Binance spot symbol that is not in the catalog yet.
 *
 * The chart can be opened for a symbol the catalog does not currently list
 * (restored session, typed search). Registering it keeps the whole price layer
 * on one `MarketSymbol` instead of silently falling back to 2 decimals.
 */
export function registerBinanceSpotSymbol(providerSymbol: string): MarketSymbol {
  const ticker = binanceProviderSymbol(providerSymbol);
  const existing = byId.get(`BINANCE:${ticker}`);
  if (existing) return existing;
  const symbol = marketSymbolFromBinanceSpot(ticker);
  MARKET_SYMBOLS.push(symbol);
  byId.set(symbol.id.toUpperCase(), symbol);
  notifyMarketSymbolMetadata();
  return symbol;
}

/**
 * Apply the exchange-reported tick size to a registered symbol.
 * Returns true only when something actually changed, so subscribers can skip
 * redundant renders.
 */
export function applyMarketSymbolTickSize(
  symbolId: string,
  tickSize: number,
  pricePrecision: number,
): boolean {
  const symbol = byId.get(symbolId.trim().toUpperCase());
  if (!symbol) return false;
  if (
    !Number.isFinite(tickSize) ||
    tickSize <= 0 ||
    !Number.isInteger(pricePrecision) ||
    pricePrecision < 0 ||
    pricePrecision > 12
  ) {
    return false;
  }
  if (symbol.tickSize === tickSize && symbol.pricePrecision === pricePrecision) {
    return false;
  }
  // Replace the entry instead of mutating it: React memos and painters key on
  // the `MarketSymbol` identity, so an in-place write would leave the price
  // axis showing the fallback precision until some unrelated render happened.
  const updated: MarketSymbol = { ...symbol, tickSize, pricePrecision };
  const index = MARKET_SYMBOLS.findIndex(
    (entry) => entry.id.toUpperCase() === symbol.id.toUpperCase(),
  );
  if (index >= 0) MARKET_SYMBOLS[index] = updated;
  byId.set(symbol.id.toUpperCase(), updated);
  notifyMarketSymbolMetadata();
  return true;
}

export function getAllMarketSymbols(): MarketSymbol[] {
  return [...MARKET_SYMBOLS];
}

export function replaceMarketSymbols(symbols: MarketSymbol[]): void {
  const retained = MARKET_SYMBOLS.filter((symbol) =>
    symbol.provider === "custom" ||
      PUBLIC_SPOT_EXCHANGES.some((provider) => provider === symbol.provider),
  );
  const normalized = normalizeUniqueSymbols([
    ...symbols,
    ...retained.filter((item) => !symbols.some((symbol) => symbol.id === item.id)),
  ]);
  MARKET_SYMBOLS.splice(0, MARKET_SYMBOLS.length, ...normalized);
  byId = new Map(normalized.map((symbol) => [symbol.id.toUpperCase(), symbol]));
  notifyMarketSymbolMetadata();
}

/** Merge public exchange catalog results without disturbing the active MT5 catalog. */
export function mergeMarketSymbols(symbols: MarketSymbol[]): void {
  const normalized = normalizeUniqueSymbols([...symbols, ...MARKET_SYMBOLS]);
  MARKET_SYMBOLS.splice(0, MARKET_SYMBOLS.length, ...normalized);
  byId = new Map(normalized.map((symbol) => [symbol.id.toUpperCase(), symbol]));
  notifyMarketSymbolMetadata();
}

/** Catalog refreshes preserve these locally configured, namespaced symbols. */
export function replaceCustomMarketSymbols(symbols: MarketSymbol[]): void {
  const normalized = normalizeUniqueSymbols([
    ...MARKET_SYMBOLS.filter((symbol) => symbol.provider !== "custom"),
    ...symbols.filter((symbol) => symbol.provider === "custom"),
  ]);
  MARKET_SYMBOLS.splice(0, MARKET_SYMBOLS.length, ...normalized);
  byId = new Map(normalized.map((symbol) => [symbol.id.toUpperCase(), symbol]));
}

/** Restores the local preview after an unavailable or empty development catalog. */
export function retainDevelopmentBtcusdtPreview(): boolean {
  if (process.env.NODE_ENV !== "development") return false;
  const symbols = getAllMarketSymbols().filter(
    (symbol) => symbol.id !== BINANCE_BTCUSDT_PREVIEW.id,
  );
  replaceMarketSymbols([...symbols, { ...BINANCE_BTCUSDT_PREVIEW }]);
  return true;
}

export function getMarketSymbol(id: string): MarketSymbol | undefined {
  return byId.get(id.trim().toUpperCase());
}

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
    exchange: "MT5",
    base,
    quote,
    pricePrecision: digits,
    tickSize: point,
    providerSymbol: rawName,
    streamable: streamable ?? false,
  };
}

/**
 * Compatibility helper for older provider code. With the MT5 catalog active,
 * callers should not reach TwelveData, so this simply returns the provider
 * symbol already supplied by the runtime registry.
 */
export function twelveDataSymbol(symbol: string): string {
  return getMarketSymbol(symbol)?.providerSymbol ?? symbol;
}

export function twelveDataSymbolMap(): Record<string, string> {
  return Object.fromEntries(
    MARKET_SYMBOLS.map((symbol) => [symbol.id, symbol.providerSymbol]),
  );
}

/** Compatibility helper for older alert/OANDA code. */
export function oandaInstrument(symbol: string): string {
  return getMarketSymbol(symbol)?.providerSymbol ?? symbol;
}

function normalizeUniqueSymbols(symbols: MarketSymbol[]): MarketSymbol[] {
  const seen = new Set<string>();
  const normalized: MarketSymbol[] = [];

  for (const symbol of symbols) {
    const id = symbol.id.trim().toUpperCase();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    normalized.push({
      ...symbol,
      id,
      providerSymbol: symbol.providerSymbol || id,
      streamable: symbol.streamable !== false,
    });
  }

  return normalized;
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
