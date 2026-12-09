/**
 * The single price-formatting entry points for symbol-aware UI.
 *
 * `formatPriceLabel` (fixed decimals + thousands grouping) stays the one
 * printer; these helpers only resolve *which* precision a price should use.
 * Every surface that prints a symbol price must go through one of them (or the
 * same `resolvePricePrecision` rule) so a symbol never renders two precisions
 * on one screen.
 */
import { formatPriceLabel } from "../../utils/priceLabel";
import { resolvePricePrecision } from "../../utils/pricePrecision";
import { getMarketSymbol } from "./symbols";

/** Shape shared by `DrawingMarketContext`, pane metadata and `MarketSymbol`. */
export interface PriceMarketLike {
  pricePrecision?: number | null;
  tickSize?: number | null;
}

/** Format a price for a symbol id, falling back to `fallbackPrecision`. */
export function formatPriceBySymbol(
  symbol: string,
  value: number,
  fallbackPrecision = 2,
): string {
  const meta = getMarketSymbol(symbol);
  return formatPriceLabel(
    value,
    resolvePricePrecision(
      meta?.pricePrecision,
      meta?.tickSize,
      fallbackPrecision,
    ),
  );
}

/** Format a price from an already-resolved market context (drawing projector). */
export function formatMarketPrice(
  value: number,
  market: PriceMarketLike | null | undefined,
  fallbackPrecision = 2,
): string {
  return formatPriceLabel(
    value,
    resolvePricePrecision(
      market?.pricePrecision,
      market?.tickSize,
      fallbackPrecision,
    ),
  );
}
