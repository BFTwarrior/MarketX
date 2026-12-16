"use client";
import { type BackendWatchlist } from "@/services/api/resources/watchlistsApi";
import { type PublicSpotProvider } from "@/services/market-data/symbols";
import { uid } from "@/utils/id";
import {
  clampSectionIndex,
  normalizeSectionTitle,
  type SectionInsertMode,
  type SymbolDropEdge,
  type WatchlistSectionMoveTarget,
} from "./watchlistLayout";
import { DEFAULT_LIST_ID } from "./watchlistSyncCore";

export type SortKey =
  | "manual"
  | "symbol"
  | "price"
  | "change"
  | "changeAbs"
  | "volume";
export type SortDir = "asc" | "desc";

export interface WatchlistSection {
  id: string;
  title: string;
  /**
   * Symbol insertion index. This keeps sections stable without changing the
   * public `watchlistSymbolsAtom` contract used by market-data subscriptions.
   */
  index: number;
}

export interface WatchlistList {
  id: string;
  name: string;
  symbols: string[];
  sections: WatchlistSection[];
  shared: boolean;
  sortKey: SortKey;
  sortDir: SortDir;
  builtIn?: true;
  /** Public exchange identity for the seeded exchange list menu icon. */
  provider?: PublicSpotProvider;
}

export type SymbolUpdate = string[] | ((prev: string[]) => string[]);
export type AddSectionPayload = string | { title: string; index?: number };
export type MoveSymbolPayload = {
  ticker: string;
  index?: number;
  mode?: SectionInsertMode;
  targetSectionId?: string;
  targetTicker?: string;
  edge?: SymbolDropEdge;
  displayedOrder?: readonly string[];
  unsectionedStart?: boolean;
};
export type MoveSectionPayload = {
  sectionId: string;
  target: WatchlistSectionMoveTarget;
  displayedOrder?: readonly string[];
};

export const DEFAULT_LIST: WatchlistList = {
  id: DEFAULT_LIST_ID,
  name: "Watchlist",
  symbols: [],
  sections: [],
  shared: false,
  sortKey: "symbol",
  sortDir: "asc",
};

export function cleanSortKey(input: unknown, fallback: SortKey = "symbol"): SortKey {
  return input === "manual" ||
    input === "symbol" ||
    input === "price" ||
    input === "change" ||
    input === "changeAbs" ||
    input === "volume"
    ? input
    : fallback;
}

export function cleanSortDir(input: unknown, fallback: SortDir = "asc"): SortDir {
  return input === "desc" || input === "asc" ? input : fallback;
}

export function cleanSymbols(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const symbols: string[] = [];
  for (const value of input) {
    if (typeof value !== "string") continue;
    const symbol = value.trim().toUpperCase();
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    symbols.push(symbol);
  }
  return symbols;
}

function cleanSections(input: unknown, symbolCount: number): WatchlistSection[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((section): WatchlistSection | null => {
      if (!section || typeof section !== "object") return null;
      const raw = section as Partial<WatchlistSection>;
      const title =
        typeof raw.title === "string" ? normalizeSectionTitle(raw.title) : "Section";
      const index =
        typeof raw.index === "number"
          ? clampSectionIndex(raw.index, symbolCount)
          : symbolCount;
      return {
        id: typeof raw.id === "string" && raw.id ? raw.id : uid("wl_section"),
        title,
        index,
      };
    })
    .filter((section): section is WatchlistSection => !!section)
    .sort((a, b) => a.index - b.index);
}

function normalizeList(input: unknown, fallback = DEFAULT_LIST): WatchlistList {
  if (!input || typeof input !== "object") return fallback;
  const raw = input as Partial<WatchlistList>;
  const symbols = cleanSymbols(raw.symbols);
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : uid("wl"),
    name:
      typeof raw.name === "string" && raw.name.trim()
        ? raw.name.trim().slice(0, 40)
        : fallback.name,
    symbols,
    sections: cleanSections(raw.sections, symbols.length),
    shared: raw.shared === true,
    sortKey: cleanSortKey(raw.sortKey, fallback.sortKey),
    sortDir: cleanSortDir(raw.sortDir, fallback.sortDir),
  };
}

export function activeList(lists: WatchlistList[], activeId: string): WatchlistList {
  return lists.find((list) => list.id === activeId) ?? lists[0] ?? DEFAULT_LIST;
}

export function persist(lists: WatchlistList[], activeId: string): void {
  void lists;
  void activeId;
  // Watchlists are backend-owned. Jotai keeps only an in-memory optimistic cache
  // so browser localStorage cannot become a stale second source of truth.
}

export function updateActive(
  lists: WatchlistList[],
  activeId: string,
  updater: (list: WatchlistList) => WatchlistList,
): WatchlistList[] {
  const current = activeList(lists, activeId);
  if (current.builtIn) return lists;
  return lists.map((list) => (list.id === current.id ? updater(list) : list));
}

export type RemoteWatchlist = BackendWatchlist;

export function remoteWatchlistToLocal(input: RemoteWatchlist): WatchlistList {
  const fallback: WatchlistList = {
    ...DEFAULT_LIST,
    id: input.id || uid("wl"),
    name: input.name || DEFAULT_LIST.name,
  };
  return normalizeList(
    {
      id: input.id,
      name: input.name,
      symbols: input.symbols ?? [],
      sections: input.sections ?? [],
      shared: input.shared === true,
      sortKey: input.sortKey,
      sortDir: input.sortDir,
    },
    fallback,
  );
}

export const EMPTY_REMOTE_LIST: WatchlistList = {
  ...DEFAULT_LIST,
  symbols: [],
  sections: [],
};
