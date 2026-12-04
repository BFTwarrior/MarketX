/**
 * Format a price the way TradingView prints it: fixed precision plus thousands
 * grouping — `82,160.0`, never `82160.0`.
 *
 * Deliberately free of runtime imports. The chart's option builders are unit
 * tested through a plain Node build that resolves no path aliases, so anything
 * they import at runtime has to stand on its own; this keeps one single
 * implementation shared with `fmtPrice` instead of a copy that can drift.
 */
export function formatPriceLabel(value: number, precision: number): string {
  if (!Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  });
}
