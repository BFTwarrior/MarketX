"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Smile } from "lucide-react";
import { getMarketSymbol } from "@/services/market-data/symbols";
import {
  activeWatchlistIdAtom,
  activeWatchlistAtom,
  watchlistListsAtom,
  watchlistSectionsAtom,
  watchlistSymbolsAtom,
  watchlistSortDirAtom,
  watchlistSortKeyAtom,
  addWatchlistSectionAtom,
  addWatchlistSymbolAtom,
  clearWatchlistAtom,
  copyWatchlistAtom,
  createWatchlistAtom,
  removeWatchlistAtom,
  removeWatchlistSymbolAtom,
  removeWatchlistSectionAtom,
  renameWatchlistSectionAtom,
  renameWatchlistAtom,
  setActiveWatchlistAtom,
  setWatchlistSortAtom,
  getWatchlistDisplayName,
  type WatchlistSection,
} from "@/store/watchlistStore";
import { useAtomValue, useSetAtom } from "jotai";
import { appLanguageAtom } from "@/store/localeStore";
import { translate } from "@/i18n/localization";
import { getMarketDataState, marketQuoteAtom, marketSessionAtom } from "@/store/marketDataStore";
import { useMarketSymbols } from "@/store/marketSymbolStore";
import type { MarketSymbol } from "@/types";
import { setSymbolAtom, symbolAtom } from "@/store/chartStore";

import { getAlertState } from "@/store/alertStore";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { logAtom, setAlertCenterAtom } from "@/store/uiStore";
import { reportFrontendError } from "@/services/feedback/errorReporter";
import {
  normalizeAlertSymbol,
  resolveObservedSymbol,
} from "@/services/alertSymbols";
import { cn } from "@/utils/cn";
import { usePlatformDialog } from "@/components/ui/PlatformDialog";
import {
  WatchlistContextMenu,
  type WatchlistMenuState,
} from "./WatchlistContextMenu";

import type { DisplayRow } from "./watchlistModel";
import {
  WATCHLIST_ROW_HEIGHT,
  buildVisibleWatchlistRows,
  createWatchlistSortQuotesAtom,
  getWatchlistRenderWindow,
  projectWatchlistDisplayRows,
} from "./watchlistProjection";
import {
  AddSymbol,
  HeaderCell,
  SectionRow,
  WatchlistGroupRow,
  WatchRow,
} from "./watchlistRows";
import { WatchlistSymbolDetails } from "./WatchlistSymbolDetails";
import { useWatchlistDrag } from "./useWatchlistDrag";
import { useWatchlistQuoteSubscriptions } from "./useWatchlistQuoteSubscriptions";
import { WatchlistTitleMenu } from "./WatchlistTitleMenu";
import { WatchlistSettingsMenu } from "./WatchlistSettingsMenu";
import { WATCHLIST_COPY } from "./watchlistDetailsCopy";
import {
  buildWatchlistViewRows,
  getWatchlistGridTemplate,
  getNextWatchlistHeaderSort,
  type WatchlistColumn,
  type WatchlistColumnKey,
  type WatchlistDisplayOption,
  type WatchlistDisplayOptions,
  type WatchlistGroupBy,
  type WatchlistViewLabels,
} from "./watchlistView";

export function Watchlist() {
  const replayActive = Boolean(useReplayClientProjection().snapshot);
  const language = useAtomValue(appLanguageAtom);
  const copy = WATCHLIST_COPY[language];
  const activeList = useAtomValue(activeWatchlistAtom);
  const activeListId = useAtomValue(activeWatchlistIdAtom);
  const lists = useAtomValue(watchlistListsAtom);
  const symbols = useAtomValue(watchlistSymbolsAtom);
  const sections = useAtomValue(watchlistSectionsAtom);
  const sortKey = useAtomValue(watchlistSortKeyAtom);
  const sortDir = useAtomValue(watchlistSortDirAtom);
  const marketSymbols = useMarketSymbols();
  const sortQuotesAtom = useMemo(
    () => createWatchlistSortQuotesAtom(symbols, sortKey),
    [sortKey, symbols],
  );
  const sortQuotes = useAtomValue(sortQuotesAtom);

  const add = useSetAtom(addWatchlistSymbolAtom);
  const remove = useSetAtom(removeWatchlistSymbolAtom);
  const setSort = useSetAtom(setWatchlistSortAtom);
  const renameWatchlist = useSetAtom(renameWatchlistAtom);
  const createWatchlist = useSetAtom(createWatchlistAtom);
  const setActiveWatchlist = useSetAtom(setActiveWatchlistAtom);
  const removeWatchlist = useSetAtom(removeWatchlistAtom);
  const clearWatchlist = useSetAtom(clearWatchlistAtom);
  const copyWatchlist = useSetAtom(copyWatchlistAtom);
  const addSection = useSetAtom(addWatchlistSectionAtom);
  const renameSection = useSetAtom(renameWatchlistSectionAtom);
  const removeSection = useSetAtom(removeWatchlistSectionAtom);
  const activeSymbol = useAtomValue(symbolAtom);
  const activeSessionStatus = useAtomValue(marketSessionAtom(activeSymbol));
  const setSymbol = useSetAtom(setSymbolAtom);
  const setAlertCenter = useSetAtom(setAlertCenterAtom);

  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(activeList.name);
  const { requestPrompt, dialog } = usePlatformDialog();
  const renameInputRef = useRef<HTMLInputElement>(null);
  const skipRenameBlurRef = useRef(false);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>(
    {},
  );
  const [detailsCollapsed, setDetailsCollapsed] = useState(false);
  const [tableView, setTableView] = useState(true);
  const [groupBy, setGroupBy] = useState<WatchlistGroupBy>("custom");
  const [columns, setColumns] = useState<WatchlistColumn[]>(["last", "change", "changePct"]);
  const [symbolDisplay, setSymbolDisplay] = useState<WatchlistDisplayOptions>({
    logo: true,
    symbol: true,
    name: false,
  });
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [sectionDraft, setSectionDraft] = useState("");
  const skipSectionBlurRef = useRef(false);
  const watchlistBodyRef = useRef<HTMLDivElement>(null);
  const [firstVisibleRow, setFirstVisibleRow] = useState(0);
  const [watchlistBodyHeight, setWatchlistBodyHeight] = useState(0);

  useEffect(() => {
    const body = watchlistBodyRef.current;
    if (!body) return;
    const measure = () => setWatchlistBodyHeight(body.clientHeight);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const body = watchlistBodyRef.current;
    if (body) body.scrollTop = 0;
    setFirstVisibleRow(0);
  }, [activeListId]);

  const onWatchlistScroll = useCallback((event: React.UIEvent<HTMLDivElement>) => {
    const nextFirstVisibleRow = Math.floor(
      event.currentTarget.scrollTop / WATCHLIST_ROW_HEIGHT,
    );
    setFirstVisibleRow((current) =>
      current === nextFirstVisibleRow ? current : nextFirstVisibleRow,
    );
  }, []);

  const selectWatchlist = useCallback((listId: string) => {
    if (listId !== activeListId) {
      if (watchlistBodyRef.current) watchlistBodyRef.current.scrollTop = 0;
      setFirstVisibleRow(0);
    }
    setActiveWatchlist(listId);
  }, [activeListId, setActiveWatchlist]);

  useEffect(() => {
    if (!renaming) setRenameDraft(activeList.name);
  }, [activeList.name, renaming]);

  useEffect(() => {
    if (!renaming) return;
    requestAnimationFrame(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    });
  }, [renaming]);

  const displayRows = useMemo<DisplayRow[]>(
    () =>
      projectWatchlistDisplayRows({
        symbols,
        sections,
        groupBy,
        sortKey,
        sortDir,
        quotes: sortQuotes,
      }),
    [groupBy, sections, sortDir, sortKey, sortQuotes, symbols],
  );

  const symbolMetadata = useMemo(() => {
    const metadata: Record<string, Pick<MarketSymbol, "quote" | "assetClass" | "exchange">> = {};
    for (const ticker of symbols) {
      const symbol = getMarketSymbol(ticker);
      if (symbol) metadata[ticker] = symbol;
    }
    return metadata;
  }, [marketSymbols, symbols]);

  const viewLabels = useMemo<WatchlistViewLabels>(
    () => ({
      unknown: copy.unknown,
      assetClasses: {
        crypto: copy.assetCrypto,
        forex: copy.assetForex,
        metal: copy.assetMetal,
        index: copy.assetIndex,
        stock: copy.assetStock,
        commodity: copy.assetCommodity,
      },
    }),
    [copy],
  );

  const viewRows = useMemo(
    () => buildWatchlistViewRows(displayRows, groupBy, symbolMetadata, viewLabels),
    [displayRows, groupBy, symbolMetadata, viewLabels],
  );
  const visibleRows = useMemo(
    () => buildVisibleWatchlistRows(viewRows, collapsedSections, collapsedGroups),
    [collapsedGroups, collapsedSections, viewRows],
  );
  const dragVisibleRows = useMemo(
    () => buildVisibleWatchlistRows(displayRows, collapsedSections),
    [collapsedSections, displayRows],
  );
  const displayedSymbolOrder = useMemo(
    () => displayRows.flatMap((row) => (row.kind === "symbol" ? [row.ticker] : [])),
    [displayRows],
  );

  const tableColumns = useMemo(
    () => columns.filter((column): column is WatchlistColumnKey => column !== "extendedHours"),
    [columns],
  );
  const visibleColumns = tableView ? tableColumns : [];
  const gridTemplate = getWatchlistGridTemplate(visibleColumns, tableView);
  const headerColumns = {
    last: { label: translate(language, "watchlist.col.last"), sortKey: "price" },
    change: { label: translate(language, "watchlist.col.chg"), sortKey: "changeAbs" },
    changePct: { label: translate(language, "watchlist.col.chgPct"), sortKey: "change" },
    volume: { label: copy.columnVolume, sortKey: "volume" },
  } as const;
  const renderWindow = useMemo(
    () =>
      getWatchlistRenderWindow(
        visibleRows,
        firstVisibleRow,
        watchlistBodyHeight,
      ),
    [firstVisibleRow, visibleRows, watchlistBodyHeight],
  );
  const rowsToRender = renderWindow.rows;

  const renderedTickers = useMemo(
    () => rowsToRender.flatMap((row) => row.kind === "symbol" ? [row.ticker] : []),
    [rowsToRender],
  );
  useWatchlistQuoteSubscriptions(symbols, renderedTickers, sortKey);

  const commitRename = useCallback(() => {
    renameWatchlist(renameDraft);
    setRenaming(false);
  }, [renameDraft, renameWatchlist]);

  const cancelRename = useCallback(() => {
    skipRenameBlurRef.current = true;
    setRenameDraft(activeList.name);
    setRenaming(false);
  }, [activeList.name]);

  const startRename = useCallback(() => {
    setRenameDraft(activeList.name);
    setRenaming(true);
  }, [activeList.name]);

  const openCreateWatchlistDialog = useCallback(() => {
    void requestPrompt({
      title: copy.createListTitle,
      label: copy.listName,
      defaultValue: copy.untitledList,
    }).then((value) => {
      if (value == null) return;
      createWatchlist(value.trim() || copy.untitledList);
    });
  }, [copy, createWatchlist, requestPrompt]);

  const {
    consumeSuppressedClick,
    dragGhostRef,
    dragState,
    dropTarget,
    startSectionDrag,
    startSymbolDrag,
  } = useWatchlistDrag({
    bodyRef: watchlistBodyRef,
    displayedSymbolOrder,
    visibleRows: dragVisibleRows,
  });

  const log = useSetAtom(logAtom);
  const canDragSymbols = groupBy === "custom" || (groupBy === "none" && sections.length === 0);
  const toggleColumn = useCallback((column: WatchlistColumn) => {
    if (column === "extendedHours") return;
    setColumns((current) => current.includes(column)
      ? current.filter((item) => item !== column)
      : [...current, column]);
  }, []);
  const toggleDisplay = useCallback((option: WatchlistDisplayOption) => {
    setSymbolDisplay((current) => option === "logo"
      ? { ...current, logo: !current.logo }
      : { ...current, symbol: option === "symbol", name: option === "name" });
  }, []);
  const onRowClick = useCallback(
    (ticker: string) => {
      if (consumeSuppressedClick()) return;
      const meta = getMarketSymbol(ticker);
      if (!meta) {
        log("warn", `${ticker} is not available in the MT5 catalog`);
        return;
      }
      setSymbol(meta.id);
    },
    [consumeSuppressedClick, log, setSymbol],
  );
  const onRemove = useCallback((ticker: string) => remove(ticker), [remove]);

  const beginSectionRename = useCallback((section: WatchlistSection) => {
    setSectionDraft(section.title);
    setEditingSectionId(section.id);
  }, []);

  const commitSectionRename = useCallback(() => {
    if (!editingSectionId) return;
    renameSection(editingSectionId, sectionDraft);
    setEditingSectionId(null);
  }, [editingSectionId, renameSection, sectionDraft]);

  const cancelSectionRename = useCallback(() => {
    skipSectionBlurRef.current = true;
    setEditingSectionId(null);
    setSectionDraft("");
  }, []);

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

  const renderRows = () => {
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
        const sectionDropPlacement =
          dropTarget?.kind === "section" &&
          dropTarget.sectionId === row.section.id
            ? dragState?.kind === "section"
              ? (dropTarget.edge ?? "after")
              : "inside"
            : null;
        return (
          <SectionRow
            key={`section-${row.section.id}`}
            section={row.section}
            collapsed={Boolean(collapsedSections[row.section.id])}
            onToggle={() =>
              setCollapsedSections((prev) => ({
                ...prev,
                [row.section.id]: !prev[row.section.id],
              }))
            }
            editing={editingSectionId === row.section.id}
            draft={sectionDraft}
            dragging={
              dragState?.active === true &&
              dragState.kind === "section" &&
              dragState.sectionId === row.section.id
            }
            dropPlacement={sectionDropPlacement}
            onDraftChange={setSectionDraft}
            onStartRename={() => beginSectionRename(row.section)}
            onCommitRename={commitSectionRename}
            onCancelRename={cancelSectionRename}
            shouldSkipBlur={() => {
              if (!skipSectionBlurRef.current) return false;
              skipSectionBlurRef.current = false;
              return true;
            }}
            onRemove={() => removeSection(row.section.id)}
            onPointerDown={(e) => startSectionDrag(e, row.section)}
            consumeSuppressedClick={consumeSuppressedClick}
          />
        );
      }

      return (
        <WatchRow
          key={row.ticker}
          ticker={row.ticker}
          active={row.ticker === activeSymbol}
          readOnly={Boolean(activeList.builtIn)}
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
  };

  return (
    <div className="flex h-full min-w-[300px] flex-col bg-terminal-panel">
      <div className="flex h-12 shrink-0 items-center justify-between px-2">
        {renaming ? (
          <div className="mr-2 flex h-9 min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-terminal-border-strong bg-toolbar-hover px-2">
            <Smile size={15} className="shrink-0 text-ink-muted" />
            <input
              ref={renameInputRef}
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={() => {
                if (skipRenameBlurRef.current) {
                  skipRenameBlurRef.current = false;
                  return;
                }
                commitRename();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitRename();
                if (e.key === "Escape") cancelRename();
              }}
              className="min-w-0 flex-1 bg-transparent text-[14px] font-semibold text-ink outline-hidden selection:bg-brand selection:text-white"
              aria-label="Rename watchlist"
            />
          </div>
        ) : (
          <WatchlistTitleMenu
            activeId={activeListId}
            lists={lists}
            language={language}
            name={getWatchlistDisplayName(activeList, language)}
            symbolCount={symbols.length}
            sectionCount={sections.length}
            readOnly={Boolean(activeList.builtIn)}
            shared={activeList.shared}
            onSelectList={selectWatchlist}
            onRemoveList={removeWatchlist}
            onRename={startRename}
            onAddSection={() => {
              const activeIndex = symbols.indexOf(activeSymbol);
              addSection({
                title: `SECTION ${sections.length + 1}`,
                index: activeIndex >= 0 ? activeIndex : symbols.length,
              });
            }}
            onClear={clearWatchlist}
            onCopy={copyWatchlist}
            onCreate={openCreateWatchlistDialog}
          />
        )}

        <div className="flex items-center gap-0">
          <AddSymbol
            language={language}
            onAdd={add}
            existing={symbols}
            readOnly={Boolean(activeList.builtIn)}
          />
          <button
            type="button"
            aria-label={copy.advancedView}
            title={copy.advancedView}
            disabled
            className="flex h-[38px] w-[38px] shrink-0 items-center justify-center text-ink disabled:cursor-default disabled:text-ink-faint focus-ring"
          >
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <path
                fill="currentColor"
                d="M7 18.5A2.5 2.5 0 0 0 9.5 21H12v1H9.5A3.5 3.5 0 0 1 6 18.5V16h1zm15 0a3.5 3.5 0 0 1-3.5 3.5H16v-1h2.5a2.5 2.5 0 0 0 2.5-2.5V16h1zM12 7H9.5A2.5 2.5 0 0 0 7 9.5V12H6V9.5A3.5 3.5 0 0 1 9.5 6H12zm6.5-1A3.5 3.5 0 0 1 22 9.5V12h-1V9.5A2.5 2.5 0 0 0 18.5 7H16V6z"
              />
            </svg>
          </button>
          <WatchlistSettingsMenu
            language={language}
            tableView={tableView}
            groupBy={groupBy}
            columns={columns}
            display={symbolDisplay}
            onTableViewChange={setTableView}
            onGroupByChange={setGroupBy}
            onColumnToggle={toggleColumn}
            onDisplayToggle={toggleDisplay}
          />
        </div>
      </div>

      {tableView && (
        <div
          className={cn(
            "grid h-[30px] shrink-0 items-center gap-x-1 border-b border-terminal-border bg-transparent px-2",
            dragState?.active && "bg-terminal-panel/95",
          )}
          style={{ gridTemplateColumns: gridTemplate }}
          data-watchlist-drop="unsectioned"
        >
          <HeaderCell
            label={translate(language, "watchlist.col.symbol")}
            k="symbol"
            sortKey={sortKey}
            sortDir={sortDir}
            onSort={(key) => setSort(getNextWatchlistHeaderSort(key, sortKey, sortDir))}
          />
          {visibleColumns.map((column) => {
            const header = headerColumns[column];
            return (
              <HeaderCell
                key={column}
                label={header.label}
                k={header.sortKey}
                sortKey={sortKey}
                sortDir={sortDir}
                onSort={(key) => setSort(getNextWatchlistHeaderSort(key, sortKey, sortDir))}
                right
              />
            );
          })}
        </div>
      )}
      <div
        ref={watchlistBodyRef}
        onScroll={onWatchlistScroll}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
      >
        {dragState?.active && groupBy === "custom" && sections.length > 0 && (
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
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none"
          style={{ height: renderWindow.topSpacerHeight }}
        />
        {renderRows()}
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
          disableSymbolRemoval={Boolean(activeList.builtIn)}
        />
      )}
      {dialog}
    </div>
  );
}

