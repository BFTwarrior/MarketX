import type { WatchlistList, WatchlistSection } from "./watchlistModel";

type WatchlistLayoutToken =
  | { kind: "section"; section: WatchlistSection }
  | { kind: "symbol"; ticker: string };

export function clampSectionIndex(index: number, symbolCount: number): number {
  if (!Number.isFinite(index)) return symbolCount;
  return Math.max(0, Math.min(symbolCount, Math.round(index)));
}

export function toLayoutTokens(list: WatchlistList): WatchlistLayoutToken[] {
  const order = new Map(list.sections.map((section, index) => [section.id, index]));
  const sections = [...list.sections].sort((a, b) => {
    const byIndex = a.index - b.index;
    if (byIndex !== 0) return byIndex;
    return (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
  });
  const tokens: WatchlistLayoutToken[] = [];
  let sectionIndex = 0;

  for (let index = 0; index <= list.symbols.length; index += 1) {
    while (
      sections[sectionIndex] &&
      sections[sectionIndex].index === index
    ) {
      tokens.push({ kind: "section", section: sections[sectionIndex] });
      sectionIndex += 1;
    }
    if (index < list.symbols.length) {
      tokens.push({ kind: "symbol", ticker: list.symbols[index] });
    }
  }

  while (sections[sectionIndex]) {
    tokens.push({ kind: "section", section: sections[sectionIndex] });
    sectionIndex += 1;
  }

  return tokens;
}

export function fromLayoutTokens(
  list: WatchlistList,
  tokens: WatchlistLayoutToken[],
): WatchlistList {
  const symbols: string[] = [];
  const sections: WatchlistSection[] = [];

  for (const token of tokens) {
    if (token.kind === "symbol") {
      symbols.push(token.ticker);
    } else {
      sections.push({
        ...token.section,
        index: clampSectionIndex(symbols.length, list.symbols.length),
      });
    }
  }

  return { ...list, symbols, sections };
}

export function tokenIndexForSymbolBoundary(
  tokens: WatchlistLayoutToken[],
  boundaryIndex: number,
): number {
  let symbolsSeen = 0;

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.kind !== "symbol") continue;
    if (symbolsSeen === boundaryIndex) return index;
    symbolsSeen += 1;
  }

  return tokens.length;
}
