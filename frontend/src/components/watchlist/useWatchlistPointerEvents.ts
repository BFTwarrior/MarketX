import { useEffect } from "react";
import type { MutableRefObject } from "react";
import type {
  WatchlistDragState,
  WatchlistDropTarget,
} from "./watchlistModel";

interface PointerEventsInput {
  dragStateRef: MutableRefObject<WatchlistDragState | null>;
  setDragState: (state: WatchlistDragState | null) => void;
  dropTargetRef: MutableRefObject<WatchlistDropTarget | null>;
  suppressNextClickRef: MutableRefObject<boolean>;
  resolveTarget: (
    x: number,
    y: number,
    kind: WatchlistDragState["kind"],
  ) => WatchlistDropTarget | null;
  updateTarget: (target: WatchlistDropTarget | null) => void;
  applyDrop: (
    state: WatchlistDragState,
    target: WatchlistDropTarget | null,
  ) => void;
  moveGhost: (x: number, y: number) => void;
  cancelGhostFrame: () => void;
  clearGhostPoint: () => void;
}

function pointerTravelled(
  event: globalThis.PointerEvent,
  state: WatchlistDragState,
) {
  return Math.hypot(event.clientX - state.startX, event.clientY - state.startY) > 5;
}

export function useWatchlistPointerEvents(input: PointerEventsInput) {
  useEffect(() => {
    const onPointerMove = (event: globalThis.PointerEvent) => {
      const previous = input.dragStateRef.current;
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
      input.dragStateRef.current = next;
      if (active !== previous.active) input.setDragState(next);
      if (!active) return;
      event.preventDefault();
      input.moveGhost(event.clientX, event.clientY);
      input.updateTarget(
        input.resolveTarget(event.clientX, event.clientY, next.kind),
      );
    };

    const onPointerUp = (event: globalThis.PointerEvent) => {
      const state = input.dragStateRef.current;
      if (!state) return;
      if (state.active || pointerTravelled(event, state)) {
        input.suppressNextClickRef.current = true;
        const finalTarget =
          input.resolveTarget(event.clientX, event.clientY, state.kind) ??
          input.dropTargetRef.current;
        input.applyDrop(state, finalTarget);
        window.setTimeout(() => {
          input.suppressNextClickRef.current = false;
        }, 0);
      }
      input.dragStateRef.current = null;
      input.cancelGhostFrame();
      input.clearGhostPoint();
      input.setDragState(null);
      input.updateTarget(null);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [
    input.applyDrop,
    input.cancelGhostFrame,
    input.clearGhostPoint,
    input.dragStateRef,
    input.dropTargetRef,
    input.moveGhost,
    input.resolveTarget,
    input.setDragState,
    input.suppressNextClickRef,
    input.updateTarget,
  ]);
}
