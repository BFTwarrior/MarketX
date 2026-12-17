"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  isSymbolEditingLocked,
  removeWatchlistAtom,
  removeWatchlistSymbolAtom,
  removeWatchlistSectionAtom,
  renameWatchlistSectionAtom,
  renameWatchlistAtom,
  setActiveWatchlistAtom,
  setWatchlistSortAtom,
  type WatchlistSection,
} from "@/store/watchlistStore";
import { useAtomValue, useSetAtom } from "jotai";
import { appLanguageAtom } from "@/store/localeStore";
import { translate } from "@/i18n/localization";
import { marketSessionAtom } from "@/store/marketDataStore";
import { useMarketSymbols } from "@/store/marketSymbolStore";
import type { MarketSymbol } from "@/types";
import { setSymbolAtom, symbolAtom } from "@/store/chartStore";
import { logAtom } from "@/store/uiStore";
import { usePlatformDialog } from "@/components/ui/PlatformDialog";
import type { DisplayRow } from "./watchlistModel";
import {
  WATCHLIST_ROW_HEIGHT,
  buildVisibleWatchlistRows,
  createWatchlistSortQuotesAtom,
  getWatchlistRenderWindow,
  projectWatchlistDisplayRows,
} from "./watchlistProjection";
import { useWatchlistDrag } from "./useWatchlistDrag";
import { useWatchlistQuoteSubscriptions } from "./useWatchlistQuoteSubscriptions";
import { WATCHLIST_COPY } from "./watchlistDetailsCopy";
import {
  buildWatchlistViewRows,
  getWatchlistGridTemplate,
  type WatchlistColumn,
  type WatchlistColumnKey,
  type WatchlistDisplayOption,
  type WatchlistDisplayOptions,
  type WatchlistGroupBy,
  type WatchlistViewLabels,
} from "./watchlistView";

function useListData() {
  const language = useAtomValue(appLanguageAtom);
  const copy = WATCHLIST_COPY[language];
  const activeList = useAtomValue(activeWatchlistAtom);
  const activeListId = useAtomValue(activeWatchlistIdAtom);
  const lists = useAtomValue(watchlistListsAtom);
  const symbols = useAtomValue(watchlistSymbolsAtom);
  const sections = useAtomValue(watchlistSectionsAtom);
  const sortKey = useAtomValue(watchlistSortKeyAtom);
  const sortDir = useAtomValue(watchlistSortDirAtom);
  const activeSymbol = useAtomValue(symbolAtom);
  const activeSessionStatus = useAtomValue(marketSessionAtom(activeSymbol));

  return { language, copy, activeList, activeListId, lists, symbols, sections,
    sortKey, sortDir, activeSymbol, activeSessionStatus };
}

type ListData = ReturnType<typeof useListData>;

function useListViewport({ activeListId }: ListData) {
  const setActiveWatchlist = useSetAtom(setActiveWatchlistAtom);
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

  return { watchlistBodyRef, firstVisibleRow, watchlistBodyHeight, onWatchlistScroll, selectWatchlist };
}

function useListDisplay({ language, copy }: ListData) {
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

  return { groupBy, setGroupBy, columns, tableView, setTableView, symbolDisplay,
    toggleColumn, toggleDisplay, visibleColumns, headerColumns, gridTemplate,
    collapsedGroups, setCollapsedGroups, collapsedSections, setCollapsedSections,
    detailsCollapsed, setDetailsCollapsed };
}

function useListRows(
  { symbols, sections, sortKey, sortDir, copy }: ListData,
  { collapsedSections, collapsedGroups, groupBy }: ReturnType<typeof useListDisplay>,
  { firstVisibleRow, watchlistBodyHeight }: ReturnType<typeof useListViewport>,
) {
  const marketSymbols = useMarketSymbols();
  const sortQuotesAtom = useMemo(
    () => createWatchlistSortQuotesAtom(symbols, sortKey),
    [sortKey, symbols],
  );
  const sortQuotes = useAtomValue(sortQuotesAtom);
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

  const viewLabels = useViewLabels(copy);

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

  return { dragVisibleRows, displayedSymbolOrder, renderWindow, rowsToRender };
}

function useListEditing({ activeList, copy }: ListData) {
  const renameWatchlist = useSetAtom(renameWatchlistAtom);
  const createWatchlist = useSetAtom(createWatchlistAtom);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(activeList.name);
  const { requestPrompt, dialog } = usePlatformDialog();
  const renameInputRef = useRef<HTMLInputElement>(null);
  const skipRenameBlurRef = useRef(false);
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

  return { renaming, renameDraft, setRenameDraft, renameInputRef, skipRenameBlurRef,
    commitRename, cancelRename, startRename, openCreateWatchlistDialog, dialog };
}

function useSectionEditing() {
  const renameSection = useSetAtom(renameWatchlistSectionAtom);
  const removeSection = useSetAtom(removeWatchlistSectionAtom);
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [sectionDraft, setSectionDraft] = useState("");
  const skipSectionBlurRef = useRef(false);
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

  return { editingSectionId, sectionDraft, skipSectionBlurRef, setSectionDraft,
    beginSectionRename, commitSectionRename, cancelSectionRename, removeSection };
}

function useListActions() {
  const add = useSetAtom(addWatchlistSymbolAtom);
  const remove = useSetAtom(removeWatchlistSymbolAtom);
  const setSort = useSetAtom(setWatchlistSortAtom);
  const removeWatchlist = useSetAtom(removeWatchlistAtom);
  const clearWatchlist = useSetAtom(clearWatchlistAtom);
  const copyWatchlist = useSetAtom(copyWatchlistAtom);
  const addSection = useSetAtom(addWatchlistSectionAtom);
  const setSymbol = useSetAtom(setSymbolAtom);
  const log = useSetAtom(logAtom);
  const onRemove = useCallback((ticker: string) => remove(ticker), [remove]);

  return { add, setSort, removeWatchlist, clearWatchlist, copyWatchlist, addSection,
    setSymbol, log, onRemove };
}

export function useWatchlistView() {
  const list = useListData();
  const viewport = useListViewport(list);
  const display = useListDisplay(list);
  const rows = useListRows(list, display, viewport);
  const editing = useListEditing(list);
  const sectionEditing = useSectionEditing();
  const actions = useListActions();
  const { setSymbol, log } = actions;
  const { sections } = list;
  const { groupBy } = display;
  const drag = useWatchlistDrag({
    bodyRef: viewport.watchlistBodyRef,
    displayedSymbolOrder: rows.displayedSymbolOrder,
    visibleRows: rows.dragVisibleRows,
  });
  const { consumeSuppressedClick } = drag;
  // A locked list (every built-in except the official default) refuses symbol
  // writes, so dragging must be disabled there too instead of animating a drop
  // that is silently discarded.
  const canDragSymbols =
    !isSymbolEditingLocked(list.activeList) &&
    (groupBy === "custom" || (groupBy === "none" && sections.length === 0));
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

  return { list, viewport, display, rows, editing, sectionEditing, actions, drag, canDragSymbols, onRowClick };
}

export type WatchlistView = ReturnType<typeof useWatchlistView>;

function useViewLabels(copy: ListData["copy"]) {
  return useMemo<WatchlistViewLabels>(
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
}
