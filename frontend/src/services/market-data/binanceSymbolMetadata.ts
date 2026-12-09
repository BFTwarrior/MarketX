/**
 * Binance spot symbol metadata hydration.
 *
 * `MarketSymbol.pricePrecision`/`tickSize` drive every price string in the app.
 * For Binance spot they are filled from the exchange's `PRICE_FILTER.tickSize`
 * (see `binanceExchangeInfo`). Symbols can appear in three ways:
 *
 *  - the startup catalog (`marketSymbolStore`),
 *  - a restored chart session or a typed search for a symbol the catalog does
 *    not list (`ensureSymbolTickSize`),
 *  - a watchlist/alert entry from a previous session.
 *
 * All three funnel through this module so one symbol always has one precision.
 */
import {
  fetchBinanceSpotTickSize,
  type BinanceExchangeInfoOptions,
  type BinanceSpotTickSize,
} from "./binanceExchangeInfo";
import {
  applyMarketSymbolTickSize,
  binanceProviderSymbol,
  getAllMarketSymbols,
  getMarketSymbol,
  registerBinanceSpotSymbol,
} from "./symbols";

export type SymbolTickSizeOptions = BinanceExchangeInfoOptions;

/**
 * Provider symbol for a Binance spot id (`BINANCE:DOGEUSDT` → `DOGEUSDT`), or
 * `null` for anything that is not explicitly namespaced to Binance. A bare
 * `EURUSD` must never be sent to Binance — it belongs to the MT5 catalog.
 */
export function binanceProviderSymbolFromSymbolId(
  symbolId: string,
): string | null {
  const trimmed = symbolId.trim().toUpperCase();
  if (!trimmed.startsWith("BINANCE:")) return null;
  const ticker = binanceProviderSymbol(trimmed);
  return ticker || null;
}

/** Every registered Binance spot symbol id (startup hydration input). */
export function knownBinanceSpotSymbols(): string[] {
  return getAllMarketSymbols()
    .filter((symbol) => symbol.provider === "binance")
    .map((symbol) => symbol.id);
}

/**
 * Ensure one symbol carries its exchange-reported tick size.
 *
 * Registers an off-catalog `BINANCE:*` symbol so the whole price layer can use
 * it, then applies the real tick. Returns `null` when the symbol is not a
 * Binance spot symbol or the lookup failed — callers keep their 2-decimal
 * fallback and the UI stays usable.
 */
export async function ensureSymbolTickSize(
  symbolId: string,
  options: SymbolTickSizeOptions = {},
): Promise<BinanceSpotTickSize | null> {
  const existing = getMarketSymbol(symbolId);
  if (existing && existing.provider !== "binance") return null;

  let resolvedId: string;
  let providerSymbol: string;
  if (existing) {
    resolvedId = existing.id;
    providerSymbol =
      existing.providerSymbol?.trim().toUpperCase() ||
      binanceProviderSymbol(existing.id);
  } else {
    const ticker = binanceProviderSymbolFromSymbolId(symbolId);
    if (!ticker) return null;
    resolvedId = registerBinanceSpotSymbol(ticker).id;
    providerSymbol = ticker;
  }
  if (!providerSymbol) return null;

  const info = await fetchBinanceSpotTickSize(providerSymbol, options);
  if (!info) return null;
  applyMarketSymbolTickSize(resolvedId, info.tickSize, info.decimals);
  return info;
}

/**
 * Backfill every registered Binance spot symbol (or the given ids). Failures
 * are per-symbol and non-fatal: each one simply keeps the fallback precision.
 */
export async function hydrateBinanceSpotMetadata(
  symbolIds?: readonly string[],
  options: SymbolTickSizeOptions = {},
): Promise<void> {
  const ids =
    symbolIds && symbolIds.length > 0 ? symbolIds : knownBinanceSpotSymbols();
  await Promise.allSettled(
    ids.map((symbolId) => ensureSymbolTickSize(symbolId, options)),
  );
}
