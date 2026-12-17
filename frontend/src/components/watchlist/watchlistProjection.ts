import { atom } from "jotai";
import type { MarketQuote } from "@/types";
import { marketQuoteAtom } from "@/store/marketDataStore";
import { sortWatchlistSymbols } from "@/store/watchlistSort";
import type { SortDir, SortKey, WatchlistSection } from "@/store/watchlistStore";
import type { DisplayRow } from "./watchlistModel";
import {
  WATCHLIST_OVERSCAN,
  WATCHLIST_ROW_HEIGHT,
  type WatchlistViewRow,
  type WatchlistGroupBy,
} from "./watchlistView";

export { WATCHLIST_OVERSCAN, WATCHLIST_ROW_HEIGHT } from "./watchlistView";

interface WatchlistProjectionInput {
  symbols: readonly string[];
  sections: readonly WatchlistSection[];
  groupBy?: WatchlistGroupBy;
  sortKey: SortKey;
  sortDir: SortDir;
  quotes: Record<string, MarketQuote>;
}

export interface WatchlistRenderWindow {
  startIndex: number;
  endIndex: number;
  rows: WatchlistViewRow[];
  topSpacerHeight: number;
  bottomSpacerHeight: number;
}

export function createWatchlistSortQuotesAtom(symbols: readonly string[], sortKey: SortKey) {
  return atom((get) => {
    if (sortKey === "manual" || sortKey === "symbol") return {};
    return Object.fromEntries(
      symbols.flatMap((ticker) => {
        const quote = get(marketQuoteAtom(ticker));
        return quote && Number.isFinite(quote.last) && quote.last > 0 ? [[ticker, quote]] : [];
      }),
    );
  });
}

export function projectWatchlistDisplayRows({
  symbols,
  sections,
  groupBy = "custom",
  sortKey,
  sortDir,
  quotes,
}: WatchlistProjectionInput): DisplayRow[] {
  const quoteSnapshot = sortKey === "volume"
    ? Object.fromEntries(Object.entries(quotes).map(([ticker, quote]) => [
        ticker,
        {
          ...quote,
          quoteVolume24h: undefined,
          volume: Number.isFinite(quote.volume) && quote.volume > 0 ? quote.volume : Number.NaN,
        },
      ]))
    : quotes;
  const entries = symbols.map((ticker, index) => ({ ticker, index }));

  if (groupBy !== "custom" || sections.length === 0) {
    return sortWatchlistSymbols(
      entries,
      sortKey,
      sortDir,
      quoteSnapshot,
    ).map(({ ticker, index }) => ({ kind: "symbol", ticker, index }));
  }

  const rows: DisplayRow[] = [];
  const sortedSections = [...sections].sort((left, right) => left.index - right.index);
  let cursor = 0;

  for (const section of sortedSections) {
    const end = Math.min(section.index, symbols.length);
    const sectionSymbols = entries.slice(cursor, end);
    const sortedSymbols = sortWatchlistSymbols(
      sectionSymbols,
      sortKey,
      sortDir,
      quoteSnapshot,
    );
    // Headings are always kept, even with no rows under them: TradingView shows
    // an empty section so it can still be renamed or deleted, and dropping it
    // would also hide a heading anchored at index 0 before the first symbol.
    for (const entry of sortedSymbols) {
      rows.push({ kind: "symbol", ticker: entry.ticker, index: entry.index });
    }
    rows.push({ kind: "section", section });
    cursor = Math.max(cursor, section.index);
  }

  const trailingSymbols = sortWatchlistSymbols(
    entries.slice(cursor),
    sortKey,
    sortDir,
    quoteSnapshot,
  );
  for (const entry of trailingSymbols) {
    rows.push({ kind: "symbol", ticker: entry.ticker, index: entry.index });
  }

  return rows;
}

export function buildVisibleWatchlistRows(
  displayRows: readonly DisplayRow[],
  collapsedSections: Readonly<Record<string, boolean>>,
): DisplayRow[];
export function buildVisibleWatchlistRows(
  displayRows: readonly WatchlistViewRow[],
  collapsedSections: Readonly<Record<string, boolean>>,
  collapsedGroups: Readonly<Record<string, boolean>>,
): WatchlistViewRow[];
export function buildVisibleWatchlistRows(
  displayRows: readonly WatchlistViewRow[],
  collapsedSections: Readonly<Record<string, boolean>>,
  collapsedGroups: Readonly<Record<string, boolean>> = {},
): WatchlistViewRow[] {
  const visibleRows: WatchlistViewRow[] = [];
  let hiddenBySection = false;
  let hiddenByGroup = false;

  for (const row of displayRows) {
    if (row.kind === "section") {
      hiddenBySection = Boolean(collapsedSections[row.section.id]);
      hiddenByGroup = false;
      visibleRows.push(row);
    } else if (row.kind === "group") {
      hiddenBySection = false;
      hiddenByGroup = Boolean(collapsedGroups[row.groupKey]);
      visibleRows.push(row);
    } else if (!hiddenBySection && !hiddenByGroup) {
      visibleRows.push(row);
    }
  }

  return visibleRows;
}

export function getWatchlistRenderWindow(
  rows: readonly WatchlistViewRow[],
  firstVisibleRow: number,
  bodyHeight: number,
  rowHeight = WATCHLIST_ROW_HEIGHT,
  overscan = WATCHLIST_OVERSCAN,
): WatchlistRenderWindow {
  const visibleCount = Math.ceil(bodyHeight / rowHeight);
  const clampedFirstRow = Math.max(
    0,
    Math.min(firstVisibleRow, rows.length - visibleCount),
  );
  const startIndex = Math.max(0, clampedFirstRow - overscan);
  const endIndex = Math.min(rows.length, clampedFirstRow + visibleCount + overscan);

  return {
    startIndex,
    endIndex,
    rows: rows.slice(startIndex, endIndex),
    topSpacerHeight: startIndex * rowHeight,
    bottomSpacerHeight: Math.max(0, rows.length - endIndex) * rowHeight,
  };
}
