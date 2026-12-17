import { useEffect, useRef, useState } from "react";
import type {
  WatchlistDragState,
  WatchlistDropTarget,
} from "./watchlistModel";

export function useWatchlistDragState() {
  const [dragState, setDragState] = useState<WatchlistDragState | null>(null);
  const [dropTarget, setDropTarget] = useState<WatchlistDropTarget | null>(null);
  const dragStateRef = useRef<WatchlistDragState | null>(null);
  const dropTargetRef = useRef<WatchlistDropTarget | null>(null);
  const dragGhostRef = useRef<HTMLDivElement>(null);
  const dragFrameRef = useRef<number | null>(null);
  const dragGhostPointRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef(false);

  useEffect(() => {
    dragStateRef.current = dragState;
  }, [dragState]);

  useEffect(() => {
    dropTargetRef.current = dropTarget;
  }, [dropTarget]);

  return {
    dragState,
    setDragState,
    dragStateRef,
    dropTarget,
    setDropTarget,
    dropTargetRef,
    dragGhostRef,
    dragFrameRef,
    dragGhostPointRef,
    suppressNextClickRef,
  };
}
