"use client";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eraser,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Smile,
  Trash2,
  X,
} from "lucide-react";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { useMarketSymbols } from "@/store/marketSymbolStore";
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
  moveWatchlistSectionAtom,
  moveWatchlistSymbolAtom,
  removeWatchlistAtom,
  removeWatchlistSymbolAtom,
  removeWatchlistSectionAtom,
  renameWatchlistSectionAtom,
  renameWatchlistAtom,
  setActiveWatchlistAtom,
  setWatchlistSortAtom,
  getWatchlistDisplayName,
  type SortKey,
  type WatchlistList,
  type WatchlistSection,
} from "@/store/watchlistStore";
import { useAtomValue, useSetAtom } from "jotai";
import { appLanguageAtom } from "@/store/localeStore";
import { translate, type AppLanguage } from "@/i18n/localization";
import { getMarketDataState, marketSessionAtom } from "@/store/marketDataStore";
import type { MarketSubscription } from "@/types";
import { useQuote } from "@/hooks/useQuote";
import {
  drawingLayoutIdAtom,
  setActiveToolAtom,
  setDrawingLayoutContextAtom,
  setEditingDrawingAtom,
  setEditingIndicatorAtom,
  setSymbolAtom,
  setTimeframeAtom,
  symbolAtom,
  timeframeAtom,
} from "@/store/chartStore";
import {
  chartPanesAtom,
  chartSymbolDropPreviewAtom,
  dropSymbolOnChartPaneAtom,
} from "@/store/replayLayoutStore";
import { getAlertState } from "@/store/alertStore";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { logAtom, setAlertCenterAtom } from "@/store/uiStore";
import { reportFrontendError } from "@/services/feedback/errorReporter";
import {
  normalizeAlertSymbol,
  resolveObservedSymbol,
} from "@/services/alertSymbols";
import { Dropdown, MenuItem } from "@/components/ui/Dropdown";
import { IconButton } from "@/components/ui/IconButton";
import { fmtPrice } from "@/utils/format";
import { cn } from "@/utils/cn";
import { SymbolLogo } from "./SymbolLogo";
import { usePlatformDialog } from "@/components/ui/PlatformDialog";
import {
  WatchlistContextMenu,
  type WatchlistMenuState,
} from "./WatchlistContextMenu";
import {
  sortWatchlistSymbols,
  type SortableWatchlistSymbol,
} from "@/store/watchlistSort";
import { monthlyVolumeRankingsAtom } from "@/services/market-data/monthlyVolumeRanking";
import {
  resolveDisplayedSymbolDropTarget,
  type SymbolDropEdge,
} from "@/store/watchlistLayout";
import {
  GRID,
  SectionDropEdge,
  type DisplayRow,
  type WatchlistDropTarget,
  WatchlistDragKind,
  WatchlistDragState,
  fmtChg,
  fmtChgPct,
  priceParts,
} from "./watchlistModel";
import {
  AddSymbol,
  HeaderCell,
  SectionRow,
  SortMenu,
  WatchRow,
  WatchlistSymbolDetails,
  WatchlistTitleMenu,
  WatchlistListMenuRow,
  WatchlistMenuRow,
} from "./watchlistRows";

const WATCHLIST_ROW_HEIGHT = 34;
const WATCHLIST_OVERSCAN = 12;

export function Watchlist() {
  const replayActive = Boolean(useReplayClientProjection().snapshot);
  const language = useAtomValue(appLanguageAtom);
  const activeList = useAtomValue(activeWatchlistAtom);
  const activeListId = useAtomValue(activeWatchlistIdAtom);
  const lists = useAtomValue(watchlistListsAtom);
  const symbols = useAtomValue(watchlistSymbolsAtom);
  const sections = useAtomValue(watchlistSectionsAtom);
  const sortKey = useAtomValue(watchlistSortKeyAtom);
  const sortDir = useAtomValue(watchlistSortDirAtom);
  const monthlyVolumeRankings = useAtomValue(monthlyVolumeRankingsAtom);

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
  const moveSection = useSetAtom(moveWatchlistSectionAtom);
  const moveSymbol = useSetAtom(moveWatchlistSymbolAtom);
  const panes = useAtomValue(chartPanesAtom);
  const activeTimeframe = useAtomValue(timeframeAtom);
  const drawingLayoutId = useAtomValue(drawingLayoutIdAtom);
  const dropSymbolOnChartPane = useSetAtom(dropSymbolOnChartPaneAtom);
  const setChartDropPreview = useSetAtom(chartSymbolDropPreviewAtom);

  const activeSymbol = useAtomValue(symbolAtom);
  const activeSessionStatus = useAtomValue(marketSessionAtom(activeSymbol));
  const setSymbol = useSetAtom(setSymbolAtom);
  const setTimeframe = useSetAtom(setTimeframeAtom);
  const setActiveTool = useSetAtom(setActiveToolAtom);
  const setEditingDrawing = useSetAtom(setEditingDrawingAtom);
  const setEditingIndicator = useSetAtom(setEditingIndicatorAtom);
  const setDrawingContext = useSetAtom(setDrawingLayoutContextAtom);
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
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [sectionDraft, setSectionDraft] = useState("");
  const skipSectionBlurRef = useRef(false);
  const [dragState, setDragState] = useState<WatchlistDragState | null>(null);
  const [dropTarget, setDropTarget] = useState<WatchlistDropTarget | null>(null);
  const watchlistBodyRef = useRef<HTMLDivElement>(null);
  const [firstVisibleRow, setFirstVisibleRow] = useState(0);
  const [watchlistBodyHeight, setWatchlistBodyHeight] = useState(0);
  const dragGhostRef = useRef<HTMLDivElement>(null);
  const dragFrameRef = useRef<number | null>(null);
  const dragGhostPointRef = useRef<{ x: number; y: number } | null>(null);
  const dragStateRef = useRef<WatchlistDragState | null>(null);
  const dropTargetRef = useRef<WatchlistDropTarget | null>(null);
  const suppressNextClickRef = useRef(false);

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

  const ordered = useMemo<SortableWatchlistSymbol[]>(() => {
    const list = symbols.map((ticker, index) => ({ ticker, index }));
    const quoteSnapshot =
      sortKey === "manual" || sortKey === "symbol"
        ? {}
        : getMarketDataState().quotes;
    return sortWatchlistSymbols(list, sortKey, sortDir, quoteSnapshot, monthlyVolumeRankings);
  }, [symbols, sortKey, sortDir, monthlyVolumeRankings]);

  const displayRows = useMemo<DisplayRow[]>(() => {
    if (!sections.length) {
      return ordered.map(({ ticker, index }) => ({
        kind: "symbol",
        ticker,
        index,
      }));
    }

    const quoteSnapshot =
      sortKey === "manual" || sortKey === "symbol"
        ? {}
        : getMarketDataState().quotes;
    const rows: DisplayRow[] = [];
    const sortedSections = [...sections].sort((a, b) => a.index - b.index);
    const pushSymbols = (from: number, to: number) => {
      const entries: SortableWatchlistSymbol[] = [];
      const end = Math.min(to, symbols.length);
      for (let index = from; index < end; index += 1) {
        entries.push({ ticker: symbols[index], index });
      }
      for (const entry of sortWatchlistSymbols(entries, sortKey, sortDir, quoteSnapshot, monthlyVolumeRankings)) {
        rows.push({ kind: "symbol", ticker: entry.ticker, index: entry.index });
      }
    };

    let cursor = 0;
    for (const section of sortedSections) {
      pushSymbols(cursor, section.index);
      rows.push({ kind: "section", section });
      cursor = Math.max(cursor, section.index);
    }
    pushSymbols(cursor, symbols.length);
    return rows;
  }, [ordered, sections, sortDir, sortKey, symbols, monthlyVolumeRankings]);

  const displayedSymbolOrder = useMemo(
    () =>
      displayRows.flatMap((row) => (row.kind === "symbol" ? [row.ticker] : [])),
    [displayRows],
  );

  const visibleRows = useMemo(() => {
    const rows: DisplayRow[] = [];
    let hiddenBySection = false;
    for (const row of displayRows) {
      if (row.kind === "section") {
        hiddenBySection = Boolean(collapsedSections[row.section.id]);
        rows.push(row);
      } else if (!hiddenBySection) {
        rows.push(row);
      }
    }
    return rows;
  }, [collapsedSections, displayRows]);

  const visibleStartIndex = Math.max(
    0,
    Math.min(visibleRows.length, firstVisibleRow - WATCHLIST_OVERSCAN),
  );
  const visibleEndIndex = Math.min(
    visibleRows.length,
    firstVisibleRow +
      Math.ceil(watchlistBodyHeight / WATCHLIST_ROW_HEIGHT) +
      WATCHLIST_OVERSCAN,
  );
  const rowsToRender = useMemo(
    () => visibleRows.slice(visibleStartIndex, visibleEndIndex),
    [visibleEndIndex, visibleRows, visibleStartIndex],
  );

  const renderedTickers = useMemo(
    () => rowsToRender.flatMap((row) => row.kind === "symbol" ? [row.ticker] : []),
    [rowsToRender],
  );
  const subscribedWatchlistTickersRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const store = getMarketDataState();
    const current = subscribedWatchlistTickersRef.current;
    const desired = new Set(renderedTickers);
    const toSubscribe: MarketSubscription[] = [];
    const toUnsubscribe: Array<{ symbol: string }> = [];
    for (const ticker of desired) {
      if (!current.has(ticker)) toSubscribe.push({ symbol: ticker, channels: ["ticker"] });
    }
    for (const ticker of current) {
      if (!desired.has(ticker)) toUnsubscribe.push({ symbol: ticker });
    }
    if (toUnsubscribe.length > 0) store.unsubscribeMany(toUnsubscribe);
    if (toSubscribe.length > 0) store.subscribeMany(toSubscribe);
    subscribedWatchlistTickersRef.current = desired;
  }, [renderedTickers]);

  useEffect(() => () => {
    const subscribed = subscribedWatchlistTickersRef.current;
    getMarketDataState().unsubscribeMany([...subscribed].map((symbol) => ({ symbol })));
    subscribed.clear();
  }, []);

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
      title: "Create new list",
      label: "List name",
      defaultValue: "Untitled list",
    }).then((value) => {
      if (value == null) return;
      createWatchlist(value.trim() || "Untitled list");
    });
  }, [createWatchlist, requestPrompt]);

  const log = useSetAtom(logAtom);
  const onRowClick = useCallback(
    (ticker: string) => {
      if (suppressNextClickRef.current) {
        suppressNextClickRef.current = false;
        return;
      }
      const meta = getMarketSymbol(ticker);
      if (!meta) {
        log("warn", `${ticker} is not available in the MT5 catalog`);
        return;
      }
      setSymbol(meta.id);
    },
    [log, setSymbol],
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

  useEffect(() => {
    dragStateRef.current = dragState;
  }, [dragState]);

  useEffect(() => {
    dropTargetRef.current = dropTarget;
  }, [dropTarget]);

  const resolvePointerDropTarget = useCallback(
    (
      clientX: number,
      clientY: number,
      dragKind: WatchlistDragKind,
    ): WatchlistDropTarget | null => {
      const elements = document
        .elementsFromPoint(clientX, clientY)
        .filter((element): element is HTMLElement => element instanceof HTMLElement);

      const closest = <T extends HTMLElement>(selector: string): T | null => {
        for (const element of elements) {
          const match = element.closest<T>(selector);
          if (match) return match;
        }
        return null;
      };

      if (dragKind === "symbol") {
        const chart = closest<HTMLElement>("[data-chart-slot]");
        const slot = Number(chart?.dataset.chartSlot);
        if (chart && Number.isInteger(slot)) {
          return { kind: "chart", key: `chart-${slot}`, slot };
        }
      }

      const unsectioned = closest<HTMLElement>("[data-watchlist-drop='unsectioned']");
      if (unsectioned) {
        return { kind: "unsectioned", key: "unsectioned-start" };
      }

      const section = closest<HTMLElement>("[data-watchlist-section-id]");
      if (section?.dataset.watchlistSectionId) {
        const sectionId = section.dataset.watchlistSectionId;
        const activeDrag = dragStateRef.current;
        if (
          dragKind === "section" &&
          activeDrag?.kind === "section" &&
          activeDrag.sectionId === sectionId
        ) {
          return null;
        }
        const sectionRect = section.getBoundingClientRect();
        const edge =
          dragKind === "section"
            ? clientY > sectionRect.top + sectionRect.height / 2
              ? "after"
              : "before"
            : undefined;
        return {
          kind: "section",
          key: `section-${sectionId}${edge ? `-${edge}` : ""}`,
          sectionId,
          edge,
        };
      }

      const symbol = closest<HTMLElement>("[data-watchlist-symbol-index]");
      if (symbol?.dataset.watchlistSymbolIndex) {
        const ticker = symbol.dataset.watchlistSymbol;
        if (!ticker) return null;
        const rect = symbol.getBoundingClientRect();
        const after = clientY > rect.top + rect.height / 2;
        const resolved = resolveDisplayedSymbolDropTarget(
          ticker,
          after,
          displayedSymbolOrder,
        );
        if (!resolved) return null;
        return {
          kind: "symbol",
          key: `symbol-${ticker}-${after ? "after" : "before"}`,
          ...resolved,
        };
      }

      const body = watchlistBodyRef.current;
      if (!body) return null;

      const bodyRect = body.getBoundingClientRect();
      const insideBody =
        clientX >= bodyRect.left &&
        clientX <= bodyRect.right &&
        clientY >= bodyRect.top &&
        clientY <= bodyRect.bottom;
      if (!insideBody) return null;

      if (visibleRows.length === 0) return null;
      const contentY = Math.max(0, clientY - bodyRect.top + body.scrollTop - 4);
      const rowIndex = Math.min(
        visibleRows.length - 1,
        Math.floor(contentY / WATCHLIST_ROW_HEIGHT),
      );
      const virtualRow = visibleRows[rowIndex];
      if (!virtualRow) return null;

      if (virtualRow.kind === "section") {
        if (dragKind === "section") {
          const rowTop =
            bodyRect.top + 4 + rowIndex * WATCHLIST_ROW_HEIGHT - body.scrollTop;
          const edge =
            clientY > rowTop + WATCHLIST_ROW_HEIGHT / 2 ? "after" : "before";
          return {
            kind: "section",
            key: "section-" + virtualRow.section.id + "-" + edge,
            sectionId: virtualRow.section.id,
            edge,
          };
        }
        return {
          kind: "section",
          key: "section-" + virtualRow.section.id,
          sectionId: virtualRow.section.id,
        };
      }

      const rowTop =
        bodyRect.top + 4 + rowIndex * WATCHLIST_ROW_HEIGHT - body.scrollTop;
      const after = clientY > rowTop + WATCHLIST_ROW_HEIGHT / 2;
      const resolved = resolveDisplayedSymbolDropTarget(
        virtualRow.ticker,
        after,
        displayedSymbolOrder,
      );
      if (!resolved) return null;
      return {
        kind: "symbol",
        key: "symbol-" + virtualRow.ticker + "-" + (after ? "after" : "before"),
        ...resolved,
      };
      return null;
    },
    [displayedSymbolOrder, symbols.length, visibleRows],
  );

  const applyPointerDrop = useCallback(
    (state: WatchlistDragState, target: WatchlistDropTarget | null) => {
      if (!target) return;
      if (target.kind === "chart") {
        if (state.kind !== "symbol") return;
        const pane = panes.find((candidate) => candidate.slot === target.slot);
        if (!pane) return;
        const timeframe = pane.initialized
          ? pane.timeframe
          : activeTimeframe;
        setActiveTool("crosshair");
        setEditingDrawing(null);
        setEditingIndicator(null);
        setDrawingContext({ layoutId: drawingLayoutId, chartId: pane.id });
        dropSymbolOnChartPane({
          slot: target.slot,
          selection: { symbol: state.ticker, timeframe },
        });
        setSymbol(state.ticker);
        setTimeframe(timeframe);
        return;
      }
      if (state.kind === "section") {
        if (target.kind === "unsectioned") {
          moveSection({
            sectionId: state.sectionId,
            target: { kind: "start" },
            displayedOrder: displayedSymbolOrder,
          });
          return;
        }
        if (target.kind === "section") {
          moveSection({
            sectionId: state.sectionId,
            target: {
              kind: "section",
              sectionId: target.sectionId,
              edge: target.edge ?? "after",
            },
            displayedOrder: displayedSymbolOrder,
          });
          return;
        }
        moveSection({
          sectionId: state.sectionId,
          target: { kind: "symbol-boundary", index: target.index },
          displayedOrder: displayedSymbolOrder,
        });
        return;
      }

      if (target.kind === "unsectioned") {
        moveSymbol({
          ticker: state.ticker,
          index: 0,
          mode: "before-section",
          displayedOrder: displayedSymbolOrder,
          unsectionedStart: true,
        });
        return;
      }
      if (target.kind === "section") {
        moveSymbol({
          ticker: state.ticker,
          index: 0,
          mode: "inside-section",
          displayedOrder: displayedSymbolOrder,
          targetSectionId: target.sectionId,
        });
        return;
      }
      if (!target.ticker) return;
      moveSymbol({
        ticker: state.ticker,
        targetTicker: target.ticker,
        edge: target.edge,
        displayedOrder: displayedSymbolOrder,
      });
    },
    [
      activeTimeframe,
      displayedSymbolOrder,
      drawingLayoutId,
      dropSymbolOnChartPane,
      moveSection,
      moveSymbol,
      panes,
      setActiveTool,
      setDrawingContext,
      setEditingDrawing,
      setEditingIndicator,
      setSymbol,
      setTimeframe,
    ],
  );

  const updateDropTarget = useCallback((target: WatchlistDropTarget | null) => {
    if (dropTargetRef.current?.key === target?.key) return;
    dropTargetRef.current = target;
    setDropTarget(target);
    const drag = dragStateRef.current;
    setChartDropPreview(
      target?.kind === "chart" && drag?.kind === "symbol"
        ? { slot: target.slot, symbol: drag.ticker }
        : null,
    );
  }, [setChartDropPreview]);

  const moveDragGhost = useCallback((x: number, y: number) => {
    dragGhostPointRef.current = { x, y };
    if (dragFrameRef.current !== null) return;

    dragFrameRef.current = window.requestAnimationFrame(() => {
      dragFrameRef.current = null;
      const point = dragGhostPointRef.current;
      const ghost = dragGhostRef.current;
      if (!point || !ghost) return;
      ghost.style.transform = `translate3d(${point.x + 12}px, ${point.y + 12}px, 0)`;
    });
  }, []);

  const cancelDragGhostFrame = useCallback(() => {
    if (dragFrameRef.current === null) return;
    window.cancelAnimationFrame(dragFrameRef.current);
    dragFrameRef.current = null;
  }, []);

  useEffect(
    () => () => {
      cancelDragGhostFrame();
      setChartDropPreview(null);
    },
    [cancelDragGhostFrame, setChartDropPreview],
  );

  useEffect(() => {
    if (!dragState) return;

    const onPointerMove = (event: PointerEvent) => {
      const prev = dragStateRef.current;
      if (!prev) return;

      const dx = event.clientX - prev.startX;
      const dy = event.clientY - prev.startY;
      const active = prev.active || Math.hypot(dx, dy) > 5;
      const next = { ...prev, x: event.clientX, y: event.clientY, active };

      dragStateRef.current = next;
      if (active !== prev.active) {
        setDragState(next);
      }

      if (active) {
        event.preventDefault();
        moveDragGhost(event.clientX, event.clientY);
        updateDropTarget(
          resolvePointerDropTarget(event.clientX, event.clientY, next.kind),
        );
      }
    };

    const onPointerUp = (event: PointerEvent) => {
      const state = dragStateRef.current;
      if (state?.active) {
        suppressNextClickRef.current = true;
        const finalTarget =
          resolvePointerDropTarget(event.clientX, event.clientY, state.kind) ??
          dropTargetRef.current;
        applyPointerDrop(state, finalTarget);
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 0);
      }
      dragStateRef.current = null;
      cancelDragGhostFrame();
      dragGhostPointRef.current = null;
      setDragState(null);
      updateDropTarget(null);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp, { once: true });
    window.addEventListener("pointercancel", onPointerUp, { once: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [
    applyPointerDrop,
    cancelDragGhostFrame,
    dragState,
    moveDragGhost,
    resolvePointerDropTarget,
    updateDropTarget,
  ]);

  const startSymbolDrag = useCallback(
    (e: React.PointerEvent<HTMLElement>, ticker: string) => {
      if (e.button !== 0) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        target.closest("[data-watchlist-no-drag]")
      ) {
        return;
      }
      const next = {
        kind: "symbol" as const,
        ticker,
        label: ticker,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        active: false,
      };
      dragStateRef.current = next;
      setDragState(next);
    },
    [],
  );

  const startSectionDrag = useCallback(
    (e: React.PointerEvent<HTMLElement>, section: WatchlistSection) => {
      if (e.button !== 0) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        target.closest("[data-watchlist-no-drag]")
      ) {
        return;
      }
      const next = {
        kind: "section" as const,
        sectionId: section.id,
        label: section.title,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        active: false,
      };
      dragStateRef.current = next;
      setDragState(next);
    },
    [],
  );

  const consumeSuppressedClick = useCallback(() => {
    if (!suppressNextClickRef.current) return false;
    suppressNextClickRef.current = false;
    return true;
  }, []);

  const [menu, setMenu] = useState<WatchlistMenuState | null>(null);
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
          dropEdge={
            dropTarget?.kind === "symbol" &&
            dropTarget.key.startsWith(`symbol-${row.ticker}-`)
              ? dropTarget.edge
              : null
          }
          index={row.index}
          onPointerDown={(e) => startSymbolDrag(e, row.ticker)}
        />
      );
    });
  };

  return (
    <div className="flex h-full flex-col bg-terminal-panel">
      <div className="flex h-10 shrink-0 items-center justify-between px-3">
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

        <div className="flex items-center gap-0.5">
          <AddSymbol
            language={language}
            onAdd={add}
            existing={symbols}
            readOnly={Boolean(activeList.builtIn)}
          />
          <IconButton
            size="sm"
            label="Toggle symbol details"
            onClick={() => setDetailsCollapsed((previous) => !previous)}
          >
            <svg width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <path
                fill="currentColor"
                d="M7 18.5A2.5 2.5 0 0 0 9.5 21H12v1H9.5A3.5 3.5 0 0 1 6 18.5V16h1zm15 0a3.5 3.5 0 0 1-3.5 3.5H16v-1h2.5a2.5 2.5 0 0 0 2.5-2.5V16h1zM12 7H9.5A2.5 2.5 0 0 0 7 9.5V12H6V9.5A3.5 3.5 0 0 1 9.5 6H12zm6.5-1A3.5 3.5 0 0 1 22 9.5V12h-1V9.5A2.5 2.5 0 0 0 18.5 7H16V6z"
              />
            </svg>
          </IconButton>
          <SortMenu language={language} sortKey={sortKey} sortDir={sortDir} onSort={setSort} />
        </div>
      </div>

      <div
        className={cn(
          GRID,
          "h-[27px] shrink-0 border-b border-terminal-border bg-transparent px-3",
          dragState?.active && "bg-terminal-panel/95",
        )}
        data-watchlist-drop="unsectioned"
      >
        <HeaderCell
          label={translate(language, "watchlist.col.symbol")}
          k="symbol"
          sortKey={sortKey}
          sortDir={sortDir}
          onSort={setSort}
        />
        <HeaderCell
          label={translate(language, "watchlist.col.last")}
          k="price"
          sortKey={sortKey}
          sortDir={sortDir}
          onSort={setSort}
          right
        />
        <HeaderCell
          label={translate(language, "watchlist.col.chg")}
          k="changeAbs"
          sortKey={sortKey}
          sortDir={sortDir}
          onSort={setSort}
          right
        />
        <HeaderCell
          label={translate(language, "watchlist.col.chgPct")}
          k="change"
          sortKey={sortKey}
          sortDir={sortDir}
          onSort={setSort}
          right
        />
      </div>

      <div
        ref={watchlistBodyRef}
        onScroll={onWatchlistScroll}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-1"
      >
        {dragState?.active && sections.length > 0 && (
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
          style={{ height: visibleStartIndex * WATCHLIST_ROW_HEIGHT }}
        />
        {renderRows()}
        <div
          aria-hidden="true"
          className="pointer-events-none"
          style={{
            height: Math.max(0, visibleRows.length - visibleEndIndex) * WATCHLIST_ROW_HEIGHT,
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
          state={menu}
          onClose={() => setMenu(null)}
          onRemove={onRemove}
          onCreateAlert={onCreateAlert}
          disableAlertCreation={replayActive}
          disableSymbolRemoval={Boolean(activeList.builtIn)}
        />
      )}
      {dialog}
    </div>
  );
}

