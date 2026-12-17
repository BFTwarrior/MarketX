"use client";

import { fmtPrice } from "@/utils/format";
import type { WatchlistSection } from "@/store/watchlistStore";
import type { SymbolDropEdge } from "@/store/watchlistLayout";

/**
 * Presentation model for the watchlist: the shared grid template, the row and
 * drag-state unions, and the four formatters that turn a quote into the cells
 * the table paints.
 *
 * Extracted from `Watchlist.tsx` so that file is about the list's data flow and
 * interaction, while the shape of a row and how a number is printed sit
 * together.
 *
 * Rule for future work: pure functions and types only — no React, no store
 * access.
 */

export type DisplayRow =
  | { kind: "section"; section: WatchlistSection }
  | { kind: "symbol"; ticker: string; index: number };

export type SectionDropEdge = "before" | "after";
export type WatchlistDragKind = "symbol" | "section";
export type WatchlistDropTarget =
  | { kind: "chart"; key: string; slot: number }
  | { kind: "unsectioned"; key: string }
  | { kind: "section"; key: string; sectionId: string; edge?: SectionDropEdge }
  | {
      kind: "symbol";
      key: string;
      ticker?: string;
      index: number;
      edge: SymbolDropEdge;
    };
export type WatchlistDragBase = {
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
};
export type WatchlistDragState = WatchlistDragBase &
  (
    | { kind: "symbol"; ticker: string; label: string }
    | { kind: "section"; sectionId: string; label: string }
  );

export function tvSign(s: string): string {
  return s.replace("-", "\u2212");
}

export function fmtChg(v: number | undefined, prec: number): string {
  if (v === undefined || !Number.isFinite(v)) return "\u2014";
  return tvSign(
    v.toLocaleString("en-US", {
      minimumFractionDigits: prec,
      maximumFractionDigits: prec,
    }),
  );
}

export function fmtChgPct(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return "\u2014";
  return tvSign(`${v.toFixed(2)}%`);
}

export function priceParts(
  v: number | undefined,
  prec: number,
  pip: boolean,
): [string, string] {
  if (v === undefined || !Number.isFinite(v)) return ["\u2014", ""];
  const s = fmtPrice(v, prec);
  return pip && prec >= 1 ? [s.slice(0, -1), s.slice(-1)] : [s, ""];
}

/**
 * Strips the venue prefix (`BINANCE:BTCUSDT` -> `BTCUSDT`) and the separator
 * exchanges put between base and quote (`OKX:BTC-USDT` -> `BTCUSDT`), matching
 * TradingView's compact row label.
 */
/**
 * Exchange-native id ("OKX:BTC-USDT", "GATE:BTC_USDT") → the compact ticker
 * TradingView shows: no exchange prefix, no separator between base and quote.
 */
export function formatWatchlistTicker(ticker: string): string {
  const stripped = ticker.replace(/^[A-Za-z0-9._-]+:/, "");
  const compact = stripped.replace(/[-_]/g, "");
  return compact || ticker;
}

/** Formats volume compactly (K / M / B) for the watchlist symbol details card. */
export function fmtWatchlistVolume(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v) || v <= 0) return "\u2014";
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2)}B`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(2)}K`;
  return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** Computes normalized [0, 1] position of last price inside [low, high]. */
export function computeDayRangeProgress(
  last: number | undefined,
  low: number | undefined,
  high: number | undefined,
): number | null {
  if (
    last === undefined ||
    low === undefined ||
    high === undefined ||
    !Number.isFinite(last) ||
    !Number.isFinite(low) ||
    !Number.isFinite(high) ||
    high <= low
  ) {
    return null;
  }
  return Math.min(1, Math.max(0, (last - low) / (high - low)));
}
