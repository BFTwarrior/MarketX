import { useCallback } from "react";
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
  dropSymbolOnChartPaneAtom,
} from "@/store/replayLayoutStore";
import {
  moveWatchlistSectionAtom,
  moveWatchlistSymbolAtom,
} from "@/store/watchlistStore";
import type {
  WatchlistDragState,
  WatchlistDropTarget,
} from "./watchlistModel";

export function useWatchlistDropAction(displayedSymbolOrder: readonly string[]) {
  const panes = useAtomValue(chartPanesAtom);
  const activeTimeframe = useAtomValue(timeframeAtom);
  const drawingLayoutId = useAtomValue(drawingLayoutIdAtom);
  const dropSymbolOnChartPane = useSetAtom(dropSymbolOnChartPaneAtom);
  const moveSection = useSetAtom(moveWatchlistSectionAtom);
  const moveSymbol = useSetAtom(moveWatchlistSymbolAtom);
  const setActiveTool = useSetAtom(setActiveToolAtom);
  const setEditingDrawing = useSetAtom(setEditingDrawingAtom);
  const setEditingIndicator = useSetAtom(setEditingIndicatorAtom);
  const setDrawingContext = useSetAtom(setDrawingLayoutContextAtom);
  const setSymbol = useSetAtom(setSymbolAtom);
  const setTimeframe = useSetAtom(setTimeframeAtom);

  return useCallback(
    (state: WatchlistDragState, target: WatchlistDropTarget | null) => {
      if (!target) return;
      if (target.kind === "chart") {
        if (state.kind !== "symbol") return;
        const pane = panes.find((candidate) => candidate.slot === target.slot);
        if (!pane) return;
        const timeframe = pane.initialized ? pane.timeframe : activeTimeframe;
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
        if (target.kind === "symbol") {
          moveSection({
            sectionId: state.sectionId,
            target: { kind: "symbol-boundary", index: target.index },
            displayedOrder: displayedSymbolOrder,
          });
        }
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
}
