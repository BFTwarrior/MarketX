"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from "react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  drawingLayoutIdAtom,
  setActiveToolAtom,
  setDrawingLayoutContextAtom,
  setEditingDrawingAtom,
  setEditingIndicatorAtom,
  setSymbolAtom,
  setTimeframeAtom,
  timeframeAtom,
} from "@/store/chartStore";
import {
  chartPanesAtom,
  chartSymbolDropPreviewAtom,
  dropSymbolOnChartPaneAtom,
} from "@/store/replayLayoutStore";
import {
  moveWatchlistSectionAtom,
  moveWatchlistSymbolAtom,
  type WatchlistSection,
} from "@/store/watchlistStore";
import {
  resolveDisplayedSymbolDropTarget,
  type SymbolDropEdge,
} from "@/store/watchlistLayout";
import {
  type DisplayRow,
  type WatchlistDropTarget,
  type WatchlistDragKind,
  type WatchlistDragState,
} from "./watchlistModel";
import { WATCHLIST_ROW_HEIGHT } from "./watchlistProjection";

interface UseWatchlistDragInput {
  bodyRef: RefObject<HTMLDivElement | null>;
  displayedSymbolOrder: readonly string[];
  visibleRows: readonly DisplayRow[];
}

export function useWatchlistDrag({
  bodyRef,
  displayedSymbolOrder,
  visibleRows,
}: UseWatchlistDragInput) {
  const panes = useAtomValue(chartPanesAtom);
  const activeTimeframe = useAtomValue(timeframeAtom);
  const drawingLayoutId = useAtomValue(drawingLayoutIdAtom);
  const dropSymbolOnChartPane = useSetAtom(dropSymbolOnChartPaneAtom);
  const setChartDropPreview = useSetAtom(chartSymbolDropPreviewAtom);
  const moveSection = useSetAtom(moveWatchlistSectionAtom);
  const moveSymbol = useSetAtom(moveWatchlistSymbolAtom);
  const setActiveTool = useSetAtom(setActiveToolAtom);
  const setEditingDrawing = useSetAtom(setEditingDrawingAtom);
  const setEditingIndicator = useSetAtom(setEditingIndicatorAtom);
  const setDrawingContext = useSetAtom(setDrawingLayoutContextAtom);
  const setSymbol = useSetAtom(setSymbolAtom);
  const setTimeframe = useSetAtom(setTimeframeAtom);

  const [dragState, setDragState] = useState<WatchlistDragState | null>(null);
  const [dropTarget, setDropTarget] = useState<WatchlistDropTarget | null>(null);
  const dragGhostRef = useRef<HTMLDivElement>(null);
  const dragFrameRef = useRef<number | null>(null);
  const dragGhostPointRef = useRef<{ x: number; y: number } | null>(null);
  const dragStateRef = useRef<WatchlistDragState | null>(null);
  const dropTargetRef = useRef<WatchlistDropTarget | null>(null);
  const suppressNextClickRef = useRef(false);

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

      const body = bodyRef.current;
      if (!body) return null;

      const bodyRect = body.getBoundingClientRect();
      const insideBody =
        clientX >= bodyRect.left &&
        clientX <= bodyRect.right &&
        clientY >= bodyRect.top &&
        clientY <= bodyRect.bottom;
      if (!insideBody || visibleRows.length === 0) return null;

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
            key: `section-${virtualRow.section.id}-${edge}`,
            sectionId: virtualRow.section.id,
            edge,
          };
        }
        return {
          kind: "section",
          key: `section-${virtualRow.section.id}`,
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
        key: `symbol-${virtualRow.ticker}-${after ? "after" : "before"}`,
        ...resolved,
      };
    },
    [bodyRef, displayedSymbolOrder, visibleRows],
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

  const updateDropTarget = useCallback(
    (target: WatchlistDropTarget | null) => {
      if (dropTargetRef.current?.key === target?.key) return;
      dropTargetRef.current = target;
      setDropTarget(target);
      const drag = dragStateRef.current;
      setChartDropPreview(
        target?.kind === "chart" && drag?.kind === "symbol"
          ? { slot: target.slot, symbol: drag.ticker }
          : null,
      );
    },
    [setChartDropPreview],
  );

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

    const onPointerMove = (event: globalThis.PointerEvent) => {
      const previous = dragStateRef.current;
      if (!previous) return;

      const dx = event.clientX - previous.startX;
      const dy = event.clientY - previous.startY;
      const active = previous.active || Math.hypot(dx, dy) > 5;
      const next = {
        ...previous,
        x: event.clientX,
        y: event.clientY,
        active,
      };

      dragStateRef.current = next;
      if (active !== previous.active) setDragState(next);

      if (active) {
        event.preventDefault();
        moveDragGhost(event.clientX, event.clientY);
        updateDropTarget(
          resolvePointerDropTarget(event.clientX, event.clientY, next.kind),
        );
      }
    };

    const onPointerUp = (event: globalThis.PointerEvent) => {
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
    (event: PointerEvent<HTMLElement>, ticker: string) => {
      if (event.button !== 0) return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("[data-watchlist-no-drag]")
      ) {
        return;
      }
      const next: WatchlistDragState = {
        kind: "symbol",
        ticker,
        label: ticker,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        active: false,
      };
      dragStateRef.current = next;
      setDragState(next);
    },
    [],
  );

  const startSectionDrag = useCallback(
    (event: PointerEvent<HTMLElement>, section: WatchlistSection) => {
      if (event.button !== 0) return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("[data-watchlist-no-drag]")
      ) {
        return;
      }
      const next: WatchlistDragState = {
        kind: "section",
        sectionId: section.id,
        label: section.title,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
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

  return {
    consumeSuppressedClick,
    dragGhostRef,
    dragState,
    dropTarget,
    startSectionDrag,
    startSymbolDrag,
  };
}
