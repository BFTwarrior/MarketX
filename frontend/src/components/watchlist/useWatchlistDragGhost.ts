import { useCallback, useEffect } from "react";
import type { MutableRefObject, RefObject } from "react";
import { useSetAtom } from "jotai";
import { chartSymbolDropPreviewAtom } from "@/store/replayLayoutStore";

interface GhostInput {
  ghostRef: RefObject<HTMLDivElement | null>;
  frameRef: MutableRefObject<number | null>;
  pointRef: MutableRefObject<{ x: number; y: number } | null>;
}

export function useWatchlistDragGhost({
  ghostRef,
  frameRef,
  pointRef,
}: GhostInput) {
  const setChartDropPreview = useSetAtom(chartSymbolDropPreviewAtom);
  const moveGhost = useCallback(
    (x: number, y: number) => {
      pointRef.current = { x, y };
      if (frameRef.current !== null) return;
      frameRef.current = window.requestAnimationFrame(() => {
        frameRef.current = null;
        const point = pointRef.current;
        const ghost = ghostRef.current;
        if (!point || !ghost) return;
        ghost.style.transform = `translate3d(${point.x + 12}px, ${point.y + 12}px, 0)`;
      });
    },
    [frameRef, ghostRef, pointRef],
  );
  const cancelGhostFrame = useCallback(() => {
    if (frameRef.current === null) return;
    window.cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
  }, [frameRef]);
  const clearGhostPoint = useCallback(() => {
    pointRef.current = null;
  }, [pointRef]);

  useEffect(
    () => () => {
      cancelGhostFrame();
      setChartDropPreview(null);
    },
    [cancelGhostFrame, setChartDropPreview],
  );

  return { moveGhost, cancelGhostFrame, clearGhostPoint };
}
