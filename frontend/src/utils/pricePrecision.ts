/**
 * Price-display precision helpers.
 *
 * The only legitimate source of a spot symbol's display precision is the
 * exchange's `PRICE_FILTER.tickSize`. This module is deliberately free of
 * runtime imports so the derivation can be unit tested through the plain Node
 * build (no path aliases) and reused by the chart option builders.
 */

const MAX_DECIMALS = 18;

/**
 * Derive the display decimals a tick size needs; `null` when unusable.
 *
 * The exchange prints tick sizes as fixed-point strings (`"0.01000000"`), so
 * trailing zeros are stripped before counting. Numbers (and scientific
 * notation such as `1e-8`) are expanded to fixed-point first — display
 * precision is a property of the value, never of how JS prints it.
 */
export function tickSizeDecimals(
  tickSize: number | string | null | undefined,
): number | null {
  if (tickSize == null) return null;
  const text = typeof tickSize === "string" ? tickSize.trim() : String(tickSize);
  if (!text) return null;
  const numeric = typeof tickSize === "number" ? tickSize : Number(text);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;

  let plain: string;
  if (/^\d+\.\d+$/.test(text)) plain = text;
  else if (/^\.\d+$/.test(text)) plain = `0${text}`;
  else if (/^\d+$/.test(text)) plain = text;
  else plain = numeric.toFixed(MAX_DECIMALS);

  const [integerPart, fractionPart = ""] = plain.split(".");
  if (!integerPart && !fractionPart) return null;
  const significantFraction = fractionPart.replace(/0+$/, "");
  return Math.min(MAX_DECIMALS, significantFraction.length);
}

/** Clamp a caller-supplied precision to something the formatters can print. */
function safePrecision(value: number | null | undefined): number | null {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 12
    ? Number(value)
    : null;
}

/**
 * Resolve the display decimals for a price: the exchange tick wins, then the
 * catalog's `pricePrecision`, then the caller's fallback. Never returns NaN.
 */
export function resolvePricePrecision(
  precision: number | null | undefined,
  tickSize: number | string | null | undefined,
  fallback = 2,
): number {
  const fromTick = tickSizeDecimals(tickSize);
  if (fromTick != null) return fromTick;
  const fromMetadata = safePrecision(precision);
  if (fromMetadata != null) return fromMetadata;
  return safePrecision(fallback) ?? 2;
}
