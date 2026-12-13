import type { MarketSymbol } from "@/types";
import type { SortDir, SortKey } from "@/store/watchlistStore";
import type { DisplayRow } from "./watchlistModel";

export const WATCHLIST_ROW_HEIGHT = 30;
export const WATCHLIST_OVERSCAN = 12;

export type WatchlistGroupBy =
  | "none"
  | "custom"
  | "currency"
  | "assetClass"
  | "sector"
  | "exchange";

export type WatchlistColumn = "last" | "change" | "changePct" | "volume" | "extendedHours";
export type WatchlistColumnKey = Exclude<WatchlistColumn, "extendedHours">;
export type WatchlistDisplayOption = "logo" | "symbol" | "name";

export interface WatchlistDisplayOptions {
  logo: boolean;
  symbol: boolean;
  name: boolean;
}

export interface WatchlistViewLabels {
  unknown: string;
  assetClasses: Partial<Record<MarketSymbol["assetClass"], string>>;
}

export type WatchlistViewRow =
  | DisplayRow
  | { kind: "group"; groupKey: string; title: string };

type SymbolGroupingMetadata = Partial<
  Pick<MarketSymbol, "quote" | "assetClass" | "exchange">
>;

const COLUMN_WIDTHS: Record<WatchlistColumnKey, string> = {
  last: "60px",
  change: "55px",
  changePct: "55px",
  volume: "60px",
};

export function getWatchlistGridTemplate(
  columns: readonly WatchlistColumn[],
  tableView = true,
): string {
  const visibleColumns = tableView
    ? columns.filter((column): column is WatchlistColumnKey => column !== "extendedHours")
    : [];

  return [
    "minmax(0, 1fr)",
    ...visibleColumns.map((column) => COLUMN_WIDTHS[column]),
  ].join(" ");
}

export function buildWatchlistViewRows(
  rows: readonly DisplayRow[],
  groupBy: WatchlistGroupBy,
  metadata: Readonly<Record<string, SymbolGroupingMetadata>>,
  labels: WatchlistViewLabels,
): WatchlistViewRow[] {
  if (groupBy === "custom") return [...rows];

  const symbols = rows.filter(
    (row): row is Extract<DisplayRow, { kind: "symbol" }> => row.kind === "symbol",
  );
  if (groupBy === "none" || groupBy === "sector") return symbols;

  const groups = new Map<string, { title: string; rows: DisplayRow[] }>();
  for (const row of symbols) {
    const symbol = metadata[row.ticker];
    const title = getGroupTitle(groupBy, symbol, labels);
    const group = groups.get(title) ?? { title, rows: [] };
    group.rows.push(row);
    groups.set(title, group);
  }

  return [...groups].flatMap(([title, group]) => [
    { kind: "group" as const, groupKey: `${groupBy}:${title}`, title },
    ...group.rows,
  ]);
}

function getGroupTitle(
  groupBy: "currency" | "assetClass" | "exchange",
  symbol: SymbolGroupingMetadata | undefined,
  labels: WatchlistViewLabels,
): string {
  if (groupBy === "currency") return symbol?.quote || labels.unknown;
  if (groupBy === "exchange") return symbol?.exchange || labels.unknown;
  return symbol?.assetClass
    ? labels.assetClasses[symbol.assetClass] ?? labels.unknown
    : labels.unknown;
}

export function matchesOpenListShortcut(
  event: Pick<KeyboardEvent, "key" | "shiftKey" | "altKey" | "ctrlKey" | "metaKey" | "target">,
): boolean {
  if (
    event.key.toLowerCase() !== "w" ||
    !event.shiftKey ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    isEditableTarget(event.target)
  ) {
    return false;
  }
  return true;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest("input, textarea, select, [contenteditable='true'], [role='textbox']"),
  );
}


export function getNextWatchlistHeaderSort(
  selected: SortKey,
  current: SortKey,
  direction: SortDir,
): SortKey {
  return selected === current && direction === "desc" ? "manual" : selected;
}
