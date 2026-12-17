"use client";

import { uid } from "../utils/id";
import type { WatchlistList, WatchlistSection } from "./watchlistStore";
import {
  clampSectionIndex,
  fromLayoutTokens,
  toLayoutTokens,
  tokenIndexForSymbolBoundary,
} from "./watchlistLayoutTokens";
import type { SectionInsertMode, SymbolDropEdge } from "./watchlistDropTargets";
export { clampSectionIndex } from "./watchlistLayoutTokens";
export {
  resolveDisplayedSymbolDropTarget,
  resolveSectionDropMode,
} from "./watchlistDropTargets";
export { sanitizeListForCatalog } from "./watchlistCatalog";
export type {
  DisplayedSymbolDropTarget,
  SectionInsertMode,
  SymbolDropEdge,
} from "./watchlistDropTargets";

export type WatchlistSectionMoveTarget =
  | { kind: "start" }
  | { kind: "symbol-boundary"; index: number }
  | { kind: "section"; sectionId: string; edge: "before" | "after" };

export function normalizeSectionTitle(title: string): string {
  return (title.trim() || "Section").slice(0, 40);
}

export function createWatchlistSection(
  title: string,
  index: number,
  symbolCount: number,
): WatchlistSection {
  return {
    id: uid("wl_section"),
    title: normalizeSectionTitle(title),
    index: clampSectionIndex(index, symbolCount),
  };
}

export function renameSectionInList(
  list: WatchlistList,
  sectionId: string,
  title: string,
): WatchlistList {
  const nextTitle = normalizeSectionTitle(title);
  return {
    ...list,
    sections: list.sections.map((section) =>
      section.id === sectionId ? { ...section, title: nextTitle } : section,
    ),
  };
}

export function removeSectionFromList(
  list: WatchlistList,
  sectionId: string,
): WatchlistList {
  return {
    ...list,
    sections: list.sections.filter((section) => section.id !== sectionId),
  };
}

export function removeSymbolFromList(
  list: WatchlistList,
  ticker: string,
): WatchlistList {
  const index = list.symbols.indexOf(ticker);
  if (index < 0) return list;
  const symbols = list.symbols.filter((symbol) => symbol !== ticker);
  // Headings are kept even when their group empties out: TradingView still shows
  // an empty section so it can be renamed or deleted, and the projection renders
  // every heading it is given.
  return {
    ...list,
    symbols,
    sections: list.sections
      .map((section) => ({
        ...section,
        index:
          section.index > index
            ? clampSectionIndex(section.index - 1, symbols.length)
            : clampSectionIndex(section.index, symbols.length),
      }))
      .filter((section) => section.index <= symbols.length),
  };
}

/**
 * Turns the currently rendered order into the canonical symbol order before a
 * manual reorder. The renderer only sorts inside section boundaries, so the
 * existing section indexes remain valid.
 */
export function materializeDisplayedSymbolOrder(
  list: WatchlistList,
  displayedOrder: readonly string[] | undefined,
): WatchlistList {
  if (!displayedOrder?.length) return list;

  const available = new Set(list.symbols);
  const seen = new Set<string>();
  const symbols: string[] = [];
  for (const ticker of displayedOrder) {
    if (!available.has(ticker) || seen.has(ticker)) continue;
    seen.add(ticker);
    symbols.push(ticker);
  }
  for (const ticker of list.symbols) {
    if (seen.has(ticker)) continue;
    seen.add(ticker);
    symbols.push(ticker);
  }

  if (
    symbols.length === list.symbols.length &&
    symbols.every((ticker, index) => ticker === list.symbols[index])
  ) {
    return list;
  }
  return { ...list, symbols };
}

/**
 * Moves a symbol next to another symbol in token space. Unlike raw array-index
 * moves, this preserves the exact side of a section divider at boundaries.
 */
export function moveSymbolRelativeToSymbolInList(
  list: WatchlistList,
  ticker: string,
  targetTicker: string,
  edge: SymbolDropEdge,
): WatchlistList {
  if (!list.symbols.includes(ticker) || !list.symbols.includes(targetTicker)) {
    return list;
  }
  if (ticker === targetTicker) return list;

  const tokens = toLayoutTokens(list);
  const movingToken = tokens.find(
    (token) => token.kind === "symbol" && token.ticker === ticker,
  );
  if (!movingToken) return list;

  const tokensWithoutSymbol = tokens.filter(
    (token) => token.kind !== "symbol" || token.ticker !== ticker,
  );
  const targetIndex = tokensWithoutSymbol.findIndex(
    (token) => token.kind === "symbol" && token.ticker === targetTicker,
  );
  if (targetIndex < 0) return list;

  const insertIndex = edge === "after" ? targetIndex + 1 : targetIndex;
  return fromLayoutTokens(list, [
    ...tokensWithoutSymbol.slice(0, insertIndex),
    movingToken,
    ...tokensWithoutSymbol.slice(insertIndex),
  ]);
}

/** Applies a row-to-row drag against the order the user was actually viewing. */
export function moveDisplayedSymbolRelativeInList(
  list: WatchlistList,
  ticker: string,
  targetTicker: string,
  edge: SymbolDropEdge,
  displayedOrder: readonly string[],
): WatchlistList {
  return moveSymbolRelativeToSymbolInList(
    materializeDisplayedSymbolOrder(list, displayedOrder),
    ticker,
    targetTicker,
    edge,
  );
}

export function moveSectionInList(
  list: WatchlistList,
  sectionId: string,
  target: WatchlistSectionMoveTarget,
): WatchlistList {
  const tokens = toLayoutTokens(list);
  const movingToken = tokens.find(
    (token) => token.kind === "section" && token.section.id === sectionId,
  );
  if (!movingToken) return list;

  if (target.kind === "section" && target.sectionId === sectionId) {
    return list;
  }

  const tokensWithoutSection = tokens.filter(
    (token) => token.kind !== "section" || token.section.id !== sectionId,
  );

  let insertIndex = 0;
  if (target.kind === "symbol-boundary") {
    insertIndex = tokenIndexForSymbolBoundary(
      tokensWithoutSection,
      clampSectionIndex(target.index, list.symbols.length),
    );
  } else if (target.kind === "section") {
    const targetIndex = tokensWithoutSection.findIndex(
      (token) =>
        token.kind === "section" && token.section.id === target.sectionId,
    );
    if (targetIndex < 0) return list;
    insertIndex = target.edge === "before" ? targetIndex : targetIndex + 1;
  }

  const nextTokens = [
    ...tokensWithoutSection.slice(0, insertIndex),
    movingToken,
    ...tokensWithoutSection.slice(insertIndex),
  ];

  return fromLayoutTokens(list, nextTokens);
}

export function moveSymbolToSectionInList(
  list: WatchlistList,
  ticker: string,
  sectionId: string,
  mode: SectionInsertMode = "inside-section",
): WatchlistList {
  if (!list.symbols.includes(ticker)) return list;

  const tokensWithoutSymbol = toLayoutTokens(list).filter(
    (token) => token.kind !== "symbol" || token.ticker !== ticker,
  );
  const sectionTokenIndex = tokensWithoutSymbol.findIndex(
    (token) => token.kind === "section" && token.section.id === sectionId,
  );
  if (sectionTokenIndex < 0) return list;

  const insertIndex =
    mode === "before-section" ? sectionTokenIndex : sectionTokenIndex + 1;
  const tokens = [
    ...tokensWithoutSymbol.slice(0, insertIndex),
    { kind: "symbol" as const, ticker },
    ...tokensWithoutSymbol.slice(insertIndex),
  ];

  return fromLayoutTokens(list, tokens);
}

export function moveSymbolToUnsectionedStartInList(
  list: WatchlistList,
  ticker: string,
): WatchlistList {
  if (!list.symbols.includes(ticker)) return list;

  const tokensWithoutSymbol = toLayoutTokens(list).filter(
    (token) => token.kind !== "symbol" || token.ticker !== ticker,
  );
  const firstSectionIndex = tokensWithoutSymbol.findIndex(
    (token) => token.kind === "section",
  );
  const insertIndex = firstSectionIndex >= 0 ? firstSectionIndex : 0;
  const tokens = [
    ...tokensWithoutSymbol.slice(0, insertIndex),
    { kind: "symbol" as const, ticker },
    ...tokensWithoutSymbol.slice(insertIndex),
  ];

  return fromLayoutTokens(list, tokens);
}

export function moveSymbolInList(
  list: WatchlistList,
  ticker: string,
  requestedIndex: number,
  mode: SectionInsertMode = "inside-section",
): WatchlistList {
  const fromIndex = list.symbols.indexOf(ticker);
  if (fromIndex < 0) return list;

  const without = list.symbols.filter((symbol) => symbol !== ticker);
  const rawIndex = clampSectionIndex(requestedIndex, list.symbols.length);
  const toIndex = clampSectionIndex(
    fromIndex < rawIndex ? rawIndex - 1 : rawIndex,
    without.length,
  );
  if (fromIndex === toIndex && rawIndex === fromIndex) {
    return list;
  }

  const symbols = [
    ...without.slice(0, toIndex),
    ticker,
    ...without.slice(toIndex),
  ];

  const sections = list.sections.map((section) => {
    let index = section.index;

    if (index > fromIndex) index -= 1;

    // Dropping "inside" a section keeps a section header before the inserted
    // symbol when the symbol is inserted at the header's index. Dropping before
    // a section shifts the header right so the symbol is placed outside it.
    if (mode === "before-section") {
      if (index >= toIndex) index += 1;
    } else if (index > toIndex) {
      index += 1;
    }

    return {
      ...section,
      index: clampSectionIndex(index, symbols.length),
    };
  });

  return { ...list, symbols, sections };
}
