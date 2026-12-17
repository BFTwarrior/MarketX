"use client";

import { useMemo, type RefObject } from "react";
import type { DisplayRow, WatchlistDropTarget } from "./watchlistModel";
import { useWatchlistDragState } from "./useWatchlistDragState";
import { useWatchlistDropAction } from "./useWatchlistDropAction";
import { useWatchlistPointerTarget } from "./useWatchlistPointerTarget";
import { useWatchlistDragGhost } from "./useWatchlistDragGhost";
import { useWatchlistPointerEvents } from "./useWatchlistPointerEvents";
import { useWatchlistDragStart } from "./useWatchlistDragStart";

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
  const state = useWatchlistDragState();
  const context = useMemo(
    () => ({ bodyRef, displayedSymbolOrder, visibleRows }),
    [bodyRef, displayedSymbolOrder, visibleRows],
  );
  const applyDrop = useWatchlistDropAction(displayedSymbolOrder);
  const { resolveTarget, updateTarget } = useWatchlistPointerTarget({
    context,
    dragStateRef: state.dragStateRef,
    dropTargetRef: state.dropTargetRef,
    setDropTarget: state.setDropTarget,
  });
  const { moveGhost, cancelGhostFrame, clearGhostPoint } = useWatchlistDragGhost({
    ghostRef: state.dragGhostRef,
    frameRef: state.dragFrameRef,
    pointRef: state.dragGhostPointRef,
  });
  useWatchlistPointerEvents({
    dragStateRef: state.dragStateRef,
    setDragState: state.setDragState,
    dropTargetRef: state.dropTargetRef,
    suppressNextClickRef: state.suppressNextClickRef,
    resolveTarget,
    updateTarget,
    applyDrop,
    moveGhost,
    cancelGhostFrame,
    clearGhostPoint,
  });
  const gestures = useWatchlistDragStart({
    dragStateRef: state.dragStateRef,
    setDragState: state.setDragState,
    suppressNextClickRef: state.suppressNextClickRef,
  });

  return {
    consumeSuppressedClick: gestures.consumeSuppressedClick,
    dragGhostRef: state.dragGhostRef,
    dragState: state.dragState,
    dropTarget: state.dropTarget as WatchlistDropTarget | null,
    startSectionDrag: gestures.startSectionDrag,
    startSymbolDrag: gestures.startSymbolDrag,
  };
}
