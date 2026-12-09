/**
 * Timeframe parsing as a dependency-free module.
 *
 * Kept separate from `market.ts` on purpose: `market.ts` is re-exported through
 * the `@/types` barrel, and the unit-test build compiles with NodeNext into
 * plain CommonJS with no path-alias resolver. A module with zero imports is the
 * only shape that both the app bundler and `node --test` can load unmodified.
 *
 * Case is significant: `1m` is one minute, `1M` is one month.
 */

export type TimeframeUnit = "s" | "m" | "H" | "D" | "W" | "M" | "t";

/**
 * Any bar width, not a closed enum.
 *
 * A chart must be able to show intervals its current provider does not serve
 * natively: a 7-minute bar is valid because seven 1-minute bars aggregate into
 * it, and a 30-second bar is valid as soon as a provider exposes second data.
 * Pinning this to a fixed union would make those intervals unrepresentable
 * everywhere downstream, so the type stays open and validity is decided at
 * runtime by {@link parseTimeframe}.
 */
export type Timeframe = `${number}${TimeframeUnit}`;

/** Seconds per unit used to derive a width that is not in the default catalog. */
const UNIT_SECONDS: Record<Exclude<TimeframeUnit, "t">, number> = {
  s: 1,
  m: 60,
  H: 3600,
  D: 86400,
  W: 604800,
  M: 2592000,
};

export interface ParsedTimeframe {
  /** Positive integer width. */
  value: number;
  unit: TimeframeUnit;
  /** Bar duration in seconds, or null for tick bars which have no duration. */
  seconds: number | null;
}

/**
 * Parse a timeframe string into width + unit.
 *
 * Rejects what a template-literal type cannot exclude on its own: zero,
 * negatives, fractions, leading zeros, a missing unit, and surrounding spaces.
 * Returns null instead of throwing so callers can fall back safely.
 */
export function parseTimeframe(value: string): ParsedTimeframe | null {
  if (typeof value !== "string") return null;
  const match = /^([1-9]\d*)([smHDWMt])$/.exec(value);
  if (!match) return null;
  const width = Number(match[1]);
  if (!Number.isSafeInteger(width) || width <= 0) return null;
  const unit = match[2] as TimeframeUnit;
  return {
    value: width,
    unit,
    seconds: unit === "t" ? null : width * UNIT_SECONDS[unit],
  };
}

/** Bar duration in seconds; null when the timeframe is malformed or tick-based. */
export function timeframeSeconds(timeframe: string): number | null {
  const parsed = parseTimeframe(timeframe);
  return parsed ? parsed.seconds : null;
}

/** True when `value` is a well-formed timeframe string. */
export function isTimeframe(value: unknown): value is Timeframe {
  return typeof value === "string" && parseTimeframe(value) !== null;
}

/** Build a canonical timeframe string from a width and unit. */
export function formatTimeframe(value: number, unit: TimeframeUnit): Timeframe | null {
  if (!Number.isSafeInteger(value) || value <= 0) return null;
  const candidate = `${value}${unit}`;
  return isTimeframe(candidate) ? candidate : null;
}

/** Base widths the market data layer can request directly; aggregation builds upwards from these. */
export const AGGREGATION_BASE_TIMEFRAMES: readonly Timeframe[] = ["5m", "1m"];

/**
 * Enabled catalog timeframes.
 *
 * Grouping is modelled on the TradingView interval menu structure
 * (TICKS / SECONDS / MINUTES / HOURS / DAYS), but no repo-side capture backs
 * the group layout: the earlier "verified against TradingView Desktop 3.4.1"
 * wording was inherited and has been removed.
 *
 * The MINUTES list was corrected against a real TradingView Desktop 3.4.1
 * interval-menu capture (2026-10-24): TradingView's default menu is
 * 1 / 3 / 5 / 15 / 30 / 45 minutes — neither 2 minutes nor 10 minutes is
 * listed. Both `2m` and `10m` remain valid custom intervals
 * (`customIntervalToTimeframe("minutes", "2" | "10")`), but they are not
 * catalog entries here either.
 *
 * TICKS and SECONDS intentionally stay as disabled placeholders in
 * `TIMEFRAME_MENU_GROUPS`: the current MT5 bridge's finest native period is 1m,
 * aggregation can only build coarser bars (`deriveAggregationPlan` skips targets
 * at or below the 1m/5m base), and the MT5 bridge README forbids synthesizing
 * candles from ticks. They cannot be served until a real tick/seconds source
 * exists.
 *
 * `deriveAggregationPlan` treats these as first-class: a catalog interval is
 * requested directly rather than rebuilt from lower bars. Without this, "5m"
 * would happily derive into "1m × 5" and every switch to a standard interval
 * would fetch five times the bars for an identical result.
 */
export const DEFAULT_TIMEFRAMES: readonly Timeframe[] = [
  "1m",
  "3m",
  "5m",
  "15m",
  "30m",
  "45m",
  "1H",
  "2H",
  "3H",
  "4H",
  "1D",
  "1W",
  "1M",
  // Multi-month widths are served, but not by a native MT5 period: they
  // aggregate from 1M by calendar month (calendarMonthAggregation.ts), because
  // a "quarter" is 90/91/92 days depending on where it starts and no fixed
  // second-width can express that.
  "3M",
  "6M",
  "12M",
];

export interface AggregationPlan {
  /** Interval to fetch from the provider. */
  base: Timeframe;
  /** How many base bars make one target bar. */
  bars: number;
}

/**
 * Derive how to build a bar width that a provider cannot serve directly.
 *
 * A 7-minute bar is seven 1-minute bars; a 20-minute bar is four 5-minute bars.
 * Prefers the largest base that divides evenly so fewer source bars are fetched.
 *
 * Returns null for widths the catalog already serves, and for widths at or below
 * the smallest base: 30-second bars cannot be built from one-minute bars, and
 * tick bars have no duration at all.
 */
export function deriveAggregationPlan(timeframe: string): AggregationPlan | null {
  if ((DEFAULT_TIMEFRAMES as readonly string[]).includes(timeframe)) return null;
  const target = parseTimeframe(timeframe);
  if (!target || target.seconds === null) return null;
  for (const base of AGGREGATION_BASE_TIMEFRAMES) {
    const baseSeconds = timeframeSeconds(base);
    if (baseSeconds === null || target.seconds <= baseSeconds) continue;
    if (target.seconds % baseSeconds === 0) {
      return { base, bars: target.seconds / baseSeconds };
    }
  }
  return null;
}
