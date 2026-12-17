export type SectionInsertMode = "before-section" | "inside-section";
export type SymbolDropEdge = "before" | "after";

export interface DisplayedSymbolDropTarget {
  ticker: string;
  index: number;
  edge: SymbolDropEdge;
}

export function resolveDisplayedSymbolDropTarget(
  ticker: string,
  after: boolean,
  displayedOrder: readonly string[],
): DisplayedSymbolDropTarget | null {
  const displayIndex = displayedOrder.indexOf(ticker);
  if (displayIndex < 0) return null;
  return {
    ticker,
    index: displayIndex + (after ? 1 : 0),
    edge: after ? "after" : "before",
  };
}

export function resolveSectionDropMode(
  pointerY: number,
  rowTop: number,
  rowHeight: number,
): SectionInsertMode {
  void pointerY;
  void rowTop;
  void rowHeight;
  return "inside-section";
}
