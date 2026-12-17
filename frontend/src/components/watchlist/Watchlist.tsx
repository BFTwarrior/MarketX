"use client";
import { lazy, Suspense, useCallback, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { getMarketDataState, marketQuoteAtom } from "@/store/marketDataStore";
import { getAlertState } from "@/store/alertStore";
import { unavailableExchangesAtom } from "@/store/marketSymbolStore";
import { isSymbolEditingLocked } from "@/store/watchlistStore";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { setAlertCenterAtom } from "@/store/uiStore";
import { reportFrontendError } from "@/services/feedback/errorReporter";
import { normalizeAlertSymbol, resolveObservedSymbol } from "@/services/alertSymbols";
import { cn } from "@/utils/cn";
import { WatchlistContextMenu, type WatchlistMenuState } from "./WatchlistContextMenu";
import { SectionRow, WatchlistGroupRow, WatchRow } from "./watchlistRows";
import { WatchlistSymbolDetails } from "./WatchlistSymbolDetails";
import { useWatchlistView, type WatchlistView } from "./useWatchlistView";
import { WatchlistToolbar, WatchlistHeader } from "./WatchlistToolbar";

const AdvancedWatchlistView = lazy(async () => {
  const module = await import("./AdvancedWatchlistView");
  return { default: module.AdvancedWatchlistView };
});

function useRowMenu() {
  const replayActive = Boolean(useReplayClientProjection().snapshot);
  const setAlertCenter = useSetAtom(setAlertCenterAtom);
  const [menu, setMenu] = useState<WatchlistMenuState | null>(null);
  const menuQuote = useAtomValue(marketQuoteAtom(menu?.ticker ?? ""));
  const onRowContext = useCallback((e: React.MouseEvent, ticker: string) => {
    e.preventDefault();
    setMenu({ ticker, x: e.clientX, y: e.clientY });
  }, []);

  const onCreateAlert = useCallback(
    (ticker: string) => {
      if (replayActive) return;
      const store = getAlertState();
      const normalizedTicker = normalizeAlertSymbol(ticker);
      const quotes = getMarketDataState().quotes;
      const observedSymbol = resolveObservedSymbol(
        normalizedTicker,
        Object.keys(quotes),
      );
      const quote = observedSymbol ? quotes[observedSymbol] : undefined;
      const price = quote?.last ?? 0;
      if (!Number.isFinite(price) || price <= 0) {
        reportFrontendError(
          new Error(`No live MT5 price is available for ${normalizedTicker}.`),
          {
            title: "Alert not created",
            logPrefix: "Watchlist alert creation skipped",
          },
        );
        return;
      }
      try {
        store.createAlert({
          symbol: normalizedTicker,
          condition: "crossUp",
          price,
        });
        setAlertCenter(true);
      } catch (error) {
        reportFrontendError(error, {
          title: "Alert not created",
          logPrefix: "Watchlist alert validation failed",
        });
      }
    },
    [replayActive, setAlertCenter],
  );

  return { menu, setMenu, menuQuote, onRowContext, onCreateAlert, replayActive };
}

function VisibleRows({ view, onRowContext }: {
  view: WatchlistView;
  onRowContext: ReturnType<typeof useRowMenu>["onRowContext"];
}) {
  const { activeSymbol, activeList } = view.list;
  const { rowsToRender } = view.rows;
  const { collapsedGroups, setCollapsedGroups,
    visibleColumns, gridTemplate, symbolDisplay } = view.display;
  const { dropTarget, dragState, startSymbolDrag } = view.drag;
  const { canDragSymbols, onRowClick, actions: { onRemove } } = view;
  const unavailable = useAtomValue(unavailableExchangesAtom);
  // Exchange headings whose catalog could not be reached, so a group with no
  // rows explains itself instead of looking like a bug.
  const unavailableSectionIds = new Set(
    unavailable.length === 0
      ? []
      : rowsToRender.flatMap((row, position) => {
          if (row.kind !== "section") return [];
          const title = row.section.title.toLowerCase();
          if (!unavailable.some((provider: string) => title.includes(provider))) return [];
          const nextSection = rowsToRender
            .slice(position + 1)
            .find((candidate) => candidate.kind === "section");
          const end =
            nextSection?.kind === "section"
              ? nextSection.section.index
              : Number.POSITIVE_INFINITY;
          const hasRows = rowsToRender.some(
            (candidate) =>
              candidate.kind === "symbol" &&
              candidate.index >= row.section.index &&
              candidate.index < end,
          );
          return hasRows ? [] : [row.section.id];
        }),
  );
  return rowsToRender.map((row) => {
    if (row.kind === "group") {
      return (
        <WatchlistGroupRow
          key={row.groupKey}
          groupKey={row.groupKey}
          label={row.title}
          collapsed={Boolean(collapsedGroups[row.groupKey])}
          onToggle={() => setCollapsedGroups((previous) => ({
            ...previous,
            [row.groupKey]: !previous[row.groupKey],
          }))}
        />
      );
    }
    if (row.kind === "section") {
      return (
        <VisibleSection
          key={`section-${row.section.id}`}
          section={row.section}
          view={view}
          unavailable={unavailableSectionIds.has(row.section.id)}
        />
      );
    }

    return (
      <WatchRow
        key={row.ticker}
        ticker={row.ticker}
        active={row.ticker === activeSymbol}
        readOnly={isSymbolEditingLocked(activeList)}
        onSelect={onRowClick}
        onRemove={onRemove}
        onContextMenu={onRowContext}
        dragging={
          dragState?.active === true &&
          dragState.kind === "symbol" &&
          dragState.ticker === row.ticker
        }
        columns={visibleColumns}
        gridTemplate={gridTemplate}
        display={symbolDisplay}
        dropEdge={
          canDragSymbols &&
          dropTarget?.kind === "symbol" &&
          dropTarget.key.startsWith(`symbol-${row.ticker}-`)
            ? dropTarget.edge
            : null
        }
        index={row.index}
        onPointerDown={(event) => {
          if (canDragSymbols) startSymbolDrag(event, row.ticker);
        }}
      />
    );
  });
}

export function Watchlist() {
  const view = useWatchlistView();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const { onRowClick } = view;
  const { activeSymbol, language, activeSessionStatus, activeList } = view.list;
  const { detailsCollapsed, setDetailsCollapsed } = view.display;
  const { dragState, dragGhostRef } = view.drag;
  const { watchlistBodyRef, onWatchlistScroll } = view.viewport;
  const { renderWindow } = view.rows;
  const { onRemove } = view.actions;
  const { dialog } = view.editing;
  const { menu, setMenu, menuQuote, onRowContext, onCreateAlert, replayActive } = useRowMenu();

  return (
    <div className="flex h-full min-w-[300px] flex-col bg-terminal-panel">
      <WatchlistToolbar view={view} advancedOpen={advancedOpen} onToggleAdvanced={() => setAdvancedOpen(previous => !previous)} />
      <WatchlistHeader view={view} />
      <div
        ref={watchlistBodyRef}
        onScroll={onWatchlistScroll}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
      >
        <SectionDropZone view={view} />
        <div
          aria-hidden="true"
          className="pointer-events-none"
          style={{ height: renderWindow.topSpacerHeight }}
        />
        <VisibleRows view={view} onRowContext={onRowContext} />
        <div
          aria-hidden="true"
          className="pointer-events-none"
          style={{
            height: renderWindow.bottomSpacerHeight,
          }}
        />
      </div>

      {activeSymbol && (
        <WatchlistSymbolDetails
          ticker={activeSymbol}
          language={language}
          sessionStatus={activeSessionStatus}
          collapsed={detailsCollapsed}
          onToggleCollapsed={() => setDetailsCollapsed((previous) => !previous)}
        />
      )}

      {dragState?.active && (
        <div
          ref={dragGhostRef}
          className="pointer-events-none fixed left-0 top-0 z-9999 rounded-lg bg-terminal-raised/95 px-2.5 py-1.5 text-xs font-semibold text-ink shadow-terminal ring-1 ring-terminal-border-strong will-change-transform"
          style={{
            transform: `translate3d(${dragState.x + 12}px, ${dragState.y + 12}px, 0)`,
          }}
        >
          {dragState.label}
        </div>
      )}

      {menu && (
        <WatchlistContextMenu
          language={language}
          state={menu}
          onClose={() => setMenu(null)}
          onRemove={onRemove}
          onCreateAlert={onCreateAlert}
          disableAlertCreation={replayActive || !menuQuote || !Number.isFinite(menuQuote.last) || menuQuote.last <= 0}
          disableSymbolRemoval={isSymbolEditingLocked(activeList)}
        />
      )}
      {dialog}
      {advancedOpen && (
        <Suspense fallback={null}>
          <AdvancedWatchlistView
            open
            onClose={() => setAdvancedOpen(false)}
            onSelectSymbol={onRowClick}
          />
        </Suspense>
      )}
    </div>
  );
}


function VisibleSection({ section, view, unavailable = false }: {
  section: WatchlistView["list"]["sections"][number];
  view: WatchlistView;
  unavailable?: boolean;
}) {
  const { collapsedSections, setCollapsedSections } = view.display;
  const { dropTarget, dragState, startSectionDrag, consumeSuppressedClick } = view.drag;
  const { editingSectionId, sectionDraft, setSectionDraft, beginSectionRename, commitSectionRename,
    cancelSectionRename, skipSectionBlurRef, removeSection } = view.sectionEditing;
  const sectionDropPlacement =
    dropTarget?.kind === "section" &&
    dropTarget.sectionId === section.id
      ? dragState?.kind === "section"
        ? (dropTarget.edge ?? "after")
        : "inside"
      : null;
  return (
    <SectionRow
      section={section}
      collapsed={Boolean(collapsedSections[section.id])}
      onToggle={() =>
        setCollapsedSections((prev) => ({
          ...prev,
          [section.id]: !prev[section.id],
        }))
      }
      editing={editingSectionId === section.id}
      draft={sectionDraft}
      dragging={
        dragState?.active === true &&
        dragState.kind === "section" &&
        dragState.sectionId === section.id
      }
      dropPlacement={sectionDropPlacement}
      onDraftChange={setSectionDraft}
      onStartRename={() => beginSectionRename(section)}
      onCommitRename={commitSectionRename}
      onCancelRename={cancelSectionRename}
      shouldSkipBlur={() => {
        if (!skipSectionBlurRef.current) return false;
        skipSectionBlurRef.current = false;
        return true;
      }}
      onRemove={() => removeSection(section.id)}
      onPointerDown={(e) => startSectionDrag(e, section)}
      consumeSuppressedClick={consumeSuppressedClick}
      unavailable={unavailable}
    />
  );
}

function SectionDropZone({ view }: { view: WatchlistView }) {
  const { dragState, dropTarget } = view.drag;
  if (!dragState?.active || view.display.groupBy !== "custom" || !view.list.sections.length) return null;
  return (
    <div
      className={cn(
        "relative mx-2 mb-0.5 h-3",
        dropTarget?.key === "unsectioned-start"
          ? "opacity-100"
          : "bg-transparent",
      )}
      data-watchlist-drop="unsectioned"
      aria-label="Drop outside sections"
    >
      <span
        className={cn(
          "pointer-events-none absolute left-0 right-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-brand shadow-accent transition-opacity duration-75",
          dropTarget?.key === "unsectioned-start"
            ? "opacity-100"
            : "opacity-0",
        )}
      />
    </div>
  );
}
