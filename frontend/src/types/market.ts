/**
 * Core market data types. Times are UNIX seconds (UTC) to match
 * lightweight-charts' `UTCTimestamp` convention.
 */

/**
 * Timeframe primitives live in `./timeframe` so they can be unit-tested without
 * the bundler's `@/` alias resolver; re-exported here to keep `@/types` as the
 * single public entry point.
 */
export {
  AGGREGATION_BASE_TIMEFRAMES,
  DEFAULT_TIMEFRAMES,
  deriveAggregationPlan,
  formatTimeframe,
  isTimeframe,
  parseTimeframe,
  timeframeSeconds,
  type AggregationPlan,
  type ParsedTimeframe,
  type Timeframe,
  type TimeframeUnit,
} from "./timeframe";

import {
  DEFAULT_TIMEFRAMES,
  timeframeSeconds as resolveTimeframeSeconds,
  type Timeframe,
} from "./timeframe";

/** Intervals the toolbar offers by default; the catalog, not the whole domain. */
export const TIMEFRAMES: Timeframe[] = [...DEFAULT_TIMEFRAMES];

/** Seconds-per-bar for the intervals the toolbar ships with. */
const CATALOG_TF_SECONDS: Record<string, number> = {
  "1m": 60,
  "3m": 180,
  "5m": 300,
  "15m": 900,
  "30m": 1800,
  "45m": 2700,
  "1H": 3600,
  "2H": 7200,
  "3H": 10800,
  "4H": 14400,
  "1D": 86400,
  "1W": 604800,
  "1M": 2592000,
};

/**
 * Seconds-per-bar lookup that also answers for custom widths.
 *
 * Roughly thirty call sites index this table directly inside arithmetic
 * (bucketing ticks, sizing history windows, choosing label formats). Extending
 * the type to allow arbitrary intervals without extending the table would make
 * every one of those silently compute `NaN`. Deriving the missing entries here
 * keeps the table total, so a "7m" chart behaves exactly like a "5m" one
 * everywhere without touching each call site.
 */
export const TF_SECONDS: Record<string, number> = new Proxy(CATALOG_TF_SECONDS, {
  get(target, property, receiver) {
    if (typeof property !== "string") return Reflect.get(target, property, receiver);
    // `Object.hasOwn` rather than a truthiness test: reading through the
    // prototype chain made `TF_SECONDS["toString"]` return a function and
    // `"toString" in TF_SECONDS` true, which contradicts the declared type.
    if (!Object.hasOwn(target, property)) {
      return resolveTimeframeSeconds(property) ?? undefined;
    }
    return target[property];
  },
  has(target, property) {
    if (typeof property !== "string") return Reflect.has(target, property);
    return Object.hasOwn(target, property) || resolveTimeframeSeconds(property) !== null;
  },
});

export interface Candle {
  /** UTC timestamp in seconds (bar open time). */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Symbol {
  ticker: string;
  name: string;
  /** Display precision for price. */
  pricePrecision: number;
  /** Minimum price increment. */
  tickSize: number;
  type: 'forex' | 'crypto' | 'stock' | 'index' | 'commodity';
}

export interface Quote {
  ticker: string;
  last: number;
  changePct: number;
  volume: number;
  high: number;
  low: number;
}
