import { TF_SECONDS, type Timeframe } from "../../types";

/** Collapses Strict Mode probes and rapid selection changes before REST starts. */
export const HISTORY_SELECTION_DEBOUNCE_MS = 75;

/**
 * Keep the first paint small and load older bars only when the user pans left.
 * Large MT5 requests are disproportionately expensive on a cold timeframe.
 *
 * The "2m" / "10m" rows are intentionally retained: neither is a default-menu
 * entry (TradingView Desktop 3.4.1 lists 1/3/5/15/30/45 minutes), but both are
 * still valid user-added custom intervals, so they keep their tuned history
 * policy.
 */
const INITIAL_BARS: Record<Timeframe, number> = {
  "1m": 900,
  "2m": 900,
  "3m": 900,
  "5m": 900,
  "10m": 900,
  "15m": 900,
  "30m": 720,
  "45m": 720,
  "1H": 600,
  "2H": 500,
  "3H": 500,
  "4H": 400,
  // TradingView's 1Y shortcut uses daily candles; 400 covers a full calendar
  // year on 24/7 markets as well as weekends and exchange holidays.
  "1D": 400,
  "1W": 100,
  "1M": 60,
};

const PAGE_BARS: Record<Timeframe, number> = {
  "1m": 1000,
  "2m": 1000,
  "3m": 1000,
  "5m": 1000,
  "10m": 1000,
  "15m": 1000,
  "30m": 720,
  "45m": 720,
  "1H": 600,
  "2H": 500,
  "3H": 500,
  "4H": 400,
  "1D": 400,
  "1W": 260,
  "1M": 60,
};

const MT5_REFRESH_MS: Record<Timeframe, number> = {
  "1m": 3_000,
  "2m": 3_000,
  "3m": 3_000,
  "5m": 3_000,
  "10m": 3_000,
  "15m": 5_000,
  "30m": 5_000,
  "45m": 5_000,
  "1H": 15_000,
  "2H": 15_000,
  "3H": 15_000,
  "4H": 30_000,
  "1D": 60_000,
  "1W": 300_000,
  "1M": 300_000,
};

/**
 * Bars to load for a width the catalog does not list.
 *
 * The tables below only cover the shipped intervals. A custom "7m" chart looked
 * up `undefined` and every caller propagated it: the initial-load gate compared
 * `candles.length < undefined` (always false, so nothing loaded) and the MT5
 * refresh timer received `undefined` as its delay, which `setInterval` treats as
 * 0ms. Deriving a finite window from the bar duration keeps those call sites on
 * a sane number without teaching each one about custom widths.
 */
function derivedBars(seconds: number | null, cap: number, floor: number): number {
  if (!seconds || seconds <= 0) return floor;
  // Aim for roughly the same calendar span the catalog targets (~9h on 1m).
  return Math.min(cap, Math.max(floor, Math.round((9 * 3600) / seconds)));
}

export function initialHistoryBars(timeframe: Timeframe): number {
  return INITIAL_BARS[timeframe] ?? derivedBars(TF_SECONDS[timeframe] ?? null, 900, 60);
}

export function historyPageBars(timeframe: Timeframe): number {
  return PAGE_BARS[timeframe] ?? derivedBars(TF_SECONDS[timeframe] ?? null, 1000, 60);
}

export function mt5HistoryRefreshMs(timeframe: Timeframe): number {
  const catalogued = MT5_REFRESH_MS[timeframe];
  if (catalogued) return catalogued;
  const seconds = TF_SECONDS[timeframe] ?? null;
  // Never below 3s — a zero interval would hammer the provider continuously.
  if (!seconds) return 15_000;
  if (seconds <= 300) return 3_000;
  if (seconds <= 3600) return 15_000;
  if (seconds <= 86400) return 60_000;
  return 300_000;
}

/** Latest MT5 refresh size; stale first paints escalate to the initial window. */
export function mt5RefreshBars(timeframe: Timeframe, fullWindow = false): number {
  if (fullWindow) return initialHistoryBars(timeframe);
  if (timeframe === "1D" || timeframe === "1W" || timeframe === "1M") return 5;
  if (timeframe === "1H" || timeframe === "2H" || timeframe === "4H") return 10;
  return 20;
}

export function mt5ActiveHistoryRequest(
  timeframe: Timeframe,
  fullWindow: boolean,
  backfillPending: boolean,
): { limit: number; refresh: true | undefined } {
  if (backfillPending) {
    return {
      limit: initialHistoryBars(timeframe),
      refresh: undefined,
    };
  }
  return {
    limit: mt5RefreshBars(timeframe, fullWindow),
    refresh: true,
  };
}

/** Maximum bar-open distance still considered adjacent for MT5 tail repair. */
export function mt5TailContinuitySeconds(timeframe: Timeframe): number {
  // Calendar months vary and broker/DST alignment can move the UTC open. Keep
  // this separate from TF_SECONDS so fixed-duration consumers remain unchanged.
  return timeframe === "1M" ? 32 * 86400 : TF_SECONDS[timeframe];
}
