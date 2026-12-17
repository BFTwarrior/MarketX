import type { RefObject } from "react";
import { resolveDisplayedSymbolDropTarget } from "@/store/watchlistLayout";
import {
  type DisplayRow,
  type WatchlistDragKind,
  type WatchlistDragState,
  type WatchlistDropTarget,
} from "./watchlistModel";
import { WATCHLIST_ROW_HEIGHT } from "./watchlistProjection";

export interface TargetContext {
  bodyRef: RefObject<HTMLDivElement | null>;
  displayedSymbolOrder: readonly string[];
  visibleRows: readonly DisplayRow[];
  activeDrag: WatchlistDragState | null;
}

function closestInStack<T extends HTMLElement>(
  elements: readonly Element[],
  selector: string,
): T | null {
  for (const element of elements) {
    const match = element.closest<T>(selector);
    if (match) return match;
  }
  return null;
}

function chartTarget(
  elements: readonly Element[],
  dragKind: WatchlistDragKind,
) {
  if (dragKind !== "symbol") return null;
  const chart = closestInStack<HTMLElement>(
    elements,
    "[data-chart-slot]",
  );
  const slot = Number(chart?.dataset.chartSlot);
  return chart && Number.isInteger(slot)
    ? { kind: "chart" as const, key: `chart-${slot}`, slot }
    : null;
}

function sectionTarget(
  section: HTMLElement,
  clientY: number,
  dragKind: WatchlistDragKind,
  activeDrag: WatchlistDragState | null,
): WatchlistDropTarget | null {
  const sectionId = section.dataset.watchlistSectionId;
  if (!sectionId) return null;
  if (
    dragKind === "section" &&
    activeDrag?.kind === "section" &&
    activeDrag.sectionId === sectionId
  ) {
    return null;
  }
  const rect = section.getBoundingClientRect();
  const edge =
    dragKind === "section"
      ? clientY > rect.top + rect.height / 2
        ? ("after" as const)
        : ("before" as const)
      : undefined;
  return {
    kind: "section",
    key: `section-${sectionId}${edge ? `-${edge}` : ""}`,
    sectionId,
    edge,
  };
}

function elementTarget(
  elements: readonly Element[],
  clientY: number,
  dragKind: WatchlistDragKind,
  context: TargetContext,
): WatchlistDropTarget | null {
  const chart = chartTarget(elements, dragKind);
  if (chart) return chart;
  const unsectioned = closestInStack<HTMLElement>(
    elements,
    "[data-watchlist-drop='unsectioned']",
  );
  if (unsectioned) {
    return { kind: "unsectioned", key: "unsectioned-start" };
  }
  const section = closestInStack<HTMLElement>(
    elements,
    "[data-watchlist-section-id]",
  );
  if (section) {
    return sectionTarget(section, clientY, dragKind, context.activeDrag);
  }
  const symbol = closestInStack<HTMLElement>(
    elements,
    "[data-watchlist-symbol-index]",
  );
  if (!symbol?.dataset.watchlistSymbolIndex) return null;
  const ticker = symbol.dataset.watchlistSymbol;
  if (!ticker) return null;
  const rect = symbol.getBoundingClientRect();
  const after = clientY > rect.top + rect.height / 2;
  const resolved = resolveDisplayedSymbolDropTarget(
    ticker,
    after,
    context.displayedSymbolOrder,
  );
  return resolved
    ? {
        kind: "symbol",
        key: `symbol-${ticker}-${after ? "after" : "before"}`,
        ...resolved,
      }
    : null;
}

function virtualTarget(
  clientX: number,
  clientY: number,
  dragKind: WatchlistDragKind,
  context: TargetContext,
): WatchlistDropTarget | null {
  const body = context.bodyRef.current;
  if (!body) return null;
  const bodyRect = body.getBoundingClientRect();
  const inside =
    clientX >= bodyRect.left &&
    clientX <= bodyRect.right &&
    clientY >= bodyRect.top &&
    clientY <= bodyRect.bottom;
  if (!inside || context.visibleRows.length === 0) return null;

  const contentY = Math.max(0, clientY - bodyRect.top + body.scrollTop - 4);
  const rowIndex = Math.min(
    context.visibleRows.length - 1,
    Math.floor(contentY / WATCHLIST_ROW_HEIGHT),
  );
  const row = context.visibleRows[rowIndex];
  if (!row) return null;
  const rowTop =
    bodyRect.top + 4 + rowIndex * WATCHLIST_ROW_HEIGHT - body.scrollTop;

  if (row.kind === "section") {
    if (dragKind !== "section") {
      return {
        kind: "section",
        key: `section-${row.section.id}`,
        sectionId: row.section.id,
      };
    }
    const edge =
      clientY > rowTop + WATCHLIST_ROW_HEIGHT / 2 ? "after" : "before";
    return {
      kind: "section",
      key: `section-${row.section.id}-${edge}`,
      sectionId: row.section.id,
      edge,
    };
  }

  const after = clientY > rowTop + WATCHLIST_ROW_HEIGHT / 2;
  const resolved = resolveDisplayedSymbolDropTarget(
    row.ticker,
    after,
    context.displayedSymbolOrder,
  );
  return resolved
    ? {
        kind: "symbol",
        key: `symbol-${row.ticker}-${after ? "after" : "before"}`,
        ...resolved,
      }
    : null;
}

export function resolvePointerDropTarget(
  clientX: number,
  clientY: number,
  dragKind: WatchlistDragKind,
  context: TargetContext,
): WatchlistDropTarget | null {
  const elements = document
    .elementsFromPoint(clientX, clientY)
    .filter((element): element is HTMLElement => element instanceof HTMLElement);
  const section = closestInStack<HTMLElement>(
    elements,
    "[data-watchlist-section-id]",
  );
  if (
    dragKind === "section" &&
    context.activeDrag?.kind === "section" &&
    section?.dataset.watchlistSectionId === context.activeDrag.sectionId
  ) {
    return null;
  }
  return (
    elementTarget(elements, clientY, dragKind, context) ??
    virtualTarget(clientX, clientY, dragKind, context)
  );
}
