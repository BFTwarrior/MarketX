import { useCallback } from "react";
import type { PointerEvent, MutableRefObject } from "react";
import type { WatchlistSection } from "@/store/watchlistStore";
import type { WatchlistDragState } from "./watchlistModel";

interface DragStartInput {
  dragStateRef: MutableRefObject<WatchlistDragState | null>;
  setDragState: (state: WatchlistDragState | null) => void;
  suppressNextClickRef: MutableRefObject<boolean>;
}

function canStartDrag(event: PointerEvent<HTMLElement>) {
  return (
    event.button === 0 &&
    !(
      event.target instanceof HTMLElement &&
      event.target.closest("[data-watchlist-no-drag]")
    )
  );
}

function dragCoordinates(event: PointerEvent<HTMLElement>) {
  return {
    startX: event.clientX,
    startY: event.clientY,
    x: event.clientX,
    y: event.clientY,
    active: false,
  };
}

export function useWatchlistDragStart({
  dragStateRef,
  setDragState,
  suppressNextClickRef,
}: DragStartInput) {
  const startSymbolDrag = useCallback(
    (event: PointerEvent<HTMLElement>, ticker: string) => {
      if (!canStartDrag(event)) return;
      const next: WatchlistDragState = {
        kind: "symbol",
        ticker,
        label: ticker,
        ...dragCoordinates(event),
      };
      dragStateRef.current = next;
      setDragState(next);
    },
    [dragStateRef, setDragState],
  );
  const startSectionDrag = useCallback(
    (event: PointerEvent<HTMLElement>, section: WatchlistSection) => {
      if (!canStartDrag(event)) return;
      const next: WatchlistDragState = {
        kind: "section",
        sectionId: section.id,
        label: section.title,
        ...dragCoordinates(event),
      };
      dragStateRef.current = next;
      setDragState(next);
    },
    [dragStateRef, setDragState],
  );
  const consumeSuppressedClick = useCallback(() => {
    if (!suppressNextClickRef.current) return false;
    suppressNextClickRef.current = false;
    return true;
  }, [suppressNextClickRef]);
  return { startSymbolDrag, startSectionDrag, consumeSuppressedClick };
}
