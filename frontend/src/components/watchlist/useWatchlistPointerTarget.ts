import { useCallback } from "react";
import { useSetAtom } from "jotai";
import { chartSymbolDropPreviewAtom } from "@/store/replayLayoutStore";
import type {
  WatchlistDragState,
  WatchlistDragKind,
  WatchlistDropTarget,
} from "./watchlistModel";
import {
  resolvePointerDropTarget,
  type TargetContext,
} from "./watchlistDragTarget";

interface PointerTargetInput {
  context: Omit<TargetContext, "activeDrag">;
  dragStateRef: React.MutableRefObject<WatchlistDragState | null>;
  dropTargetRef: React.MutableRefObject<WatchlistDropTarget | null>;
  setDropTarget: (target: WatchlistDropTarget | null) => void;
}

export function useWatchlistPointerTarget({
  context,
  dragStateRef,
  dropTargetRef,
  setDropTarget,
}: PointerTargetInput) {
  const setChartDropPreview = useSetAtom(chartSymbolDropPreviewAtom);
  const resolveTarget = useCallback(
    (x: number, y: number, kind: WatchlistDragKind) =>
      resolvePointerDropTarget(x, y, kind, {
        ...context,
        activeDrag: dragStateRef.current,
      }),
    [context, dragStateRef],
  );
  const updateTarget = useCallback(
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
    [dragStateRef, dropTargetRef, setChartDropPreview, setDropTarget],
  );
  return { resolveTarget, updateTarget };
}
