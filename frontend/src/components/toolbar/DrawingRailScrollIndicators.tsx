"use client";

import { useCallback, useEffect, useRef } from "react";
import type { RefObject } from "react";
import { cn } from "@/utils/cn";
import {
  easeToolbarScroll,
  TOOLBAR_SCROLL_RUN_MS,
  TOOLBAR_SCROLL_START_DELAY_MS,
  toolbarScrollProgress,
} from "./toolbarScrollMotion";

const SCROLL_STEP_INSET = 24;

type Direction = "up" | "down";

/**
 * TradingView-style scroll buttons for the drawing rail.
 *
 * The buttons own their visibility and motion. Every visual update is written
 * straight to the DOM, so scrolling never re-renders the drawing toolbar. That
 * keeps the click animation on time instead of stalling its first frame.
 */
export function DrawingRailScrollIndicators({
  railRef,
  scrollRef,
}: {
  railRef: RefObject<HTMLDivElement | null>;
  scrollRef: RefObject<HTMLDivElement | null>;
}) {
  const upRef = useRef<HTMLButtonElement>(null);
  const downRef = useRef<HTMLButtonElement>(null);
  const animationRef = useRef<number | null>(null);
  const hoveredRef = useRef(false);
  const activeRef = useRef<Direction | null>(null);

  const paint = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const maxScrollTop = scroller.scrollHeight - scroller.clientHeight;
    const available: Record<Direction, boolean> = {
      up: scroller.scrollTop > 1,
      down: maxScrollTop > 1 && scroller.scrollTop < maxScrollTop - 1,
    };
    for (const [direction, element] of [
      ["up", upRef.current],
      ["down", downRef.current],
    ] as const) {
      if (!element) continue;
      const shown = available[direction] && hoveredRef.current;
      element.dataset.visible = shown ? "true" : "false";
      element.dataset.active = activeRef.current === direction ? "true" : "false";
      element.style.pointerEvents = shown ? "auto" : "none";
      element.tabIndex = shown ? 0 : -1;
      element.setAttribute("aria-hidden", shown ? "false" : "true");
    }
  }, [scrollRef]);

  const syncHover = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    const x = Number(rail.dataset.pointerClientX);
    const y = Number(rail.dataset.pointerClientY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const rect = rail.getBoundingClientRect();
    const hovering = x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    if (hovering === hoveredRef.current) return;
    hoveredRef.current = hovering;
    paint();
  }, [paint, railRef]);

  const scrollRail = useCallback(
    (direction: Direction) => {
      const scroller = scrollRef.current;
      if (!scroller) return;
      if (animationRef.current !== null) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
      const maxScrollTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const step = Math.max(0, scroller.clientHeight - SCROLL_STEP_INSET);
      const target =
        direction === "down"
          ? Math.min(maxScrollTop, scroller.scrollTop + step)
          : Math.max(0, scroller.scrollTop - step);
      const start = scroller.scrollTop;
      const distance = target - start;
      if (distance === 0) {
        scroller.scrollTop = target;
        paint();
        return;
      }
      activeRef.current = direction;
      paint();
      const startedAt = performance.now();
      const tick = (now: number) => {
        const elapsed = now - startedAt;
        const progress = toolbarScrollProgress(elapsed);
        const eased = easeToolbarScroll(progress);
        scroller.scrollTop = progress === 1 ? target : start + distance * eased;
        paint();
        if (elapsed < TOOLBAR_SCROLL_START_DELAY_MS + TOOLBAR_SCROLL_RUN_MS) {
          animationRef.current = requestAnimationFrame(tick);
          return;
        }
        animationRef.current = null;
        activeRef.current = null;
        paint();
      };
      animationRef.current = requestAnimationFrame(tick);
    },
    [paint, scrollRef],
  );

  useDrawingRailScrollObservers(railRef, scrollRef, paint, syncHover);

  useEffect(
    () => () => {
      if (animationRef.current !== null) {
        cancelAnimationFrame(animationRef.current);
      }
    },
    [],
  );

  return (
    <>
      <RailScrollButton buttonRef={upRef} direction="up" onClick={() => scrollRail("up")} />
      <RailScrollButton buttonRef={downRef} direction="down" onClick={() => scrollRail("down")} />
    </>
  );
}

function useDrawingRailScrollObservers(
  railRef: RefObject<HTMLDivElement | null>,
  scrollRef: RefObject<HTMLDivElement | null>,
  paint: () => void,
  syncHover: () => void,
) {
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    paint();
    const resizeObserver = new ResizeObserver(paint);
    resizeObserver.observe(scroller);
    if (scroller.firstElementChild) {
      resizeObserver.observe(scroller.firstElementChild);
    }
    window.addEventListener("resize", paint);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", paint);
    };
  }, [paint, scrollRef]);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const rail = railRef.current;
      if (!rail) return;
      rail.dataset.pointerClientX = String(event.clientX);
      rail.dataset.pointerClientY = String(event.clientY);
      syncHover();
    };
    document.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      document.removeEventListener("pointermove", onPointerMove);
    };
  }, [railRef, syncHover]);
}

function RailScrollButton({
  buttonRef,
  direction,
  onClick,
}: {
  buttonRef: RefObject<HTMLButtonElement | null>;
  direction: Direction;
  onClick: () => void;
}) {
  const isUp = direction === "up";
  return (
    <button
      ref={buttonRef}
      type="button"
      data-drawing-rail-scroll-hint={direction}
      data-visible="false"
      aria-label={isUp ? "Scroll drawing tools up" : "Scroll drawing tools down"}
      aria-hidden="true"
      tabIndex={-1}
      onClick={onClick}
      className={cn(
        "drawing-rail-scroll-button group/scroll-button absolute inset-x-0 z-20 flex h-6 items-center justify-center overflow-hidden text-white focus-visible:outline-none",
        isUp ? "top-0 drawing-rail-scroll-from-up" : "bottom-0 drawing-rail-scroll-from-down",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "drawing-rail-scroll-icon-wrap flex items-center justify-center",
          isUp && "rotate-180",
        )}
      >
        <svg width="20" height="10" viewBox="0 0 20 10" className="drawing-rail-scroll-icon shrink-0">
          <path fill="none" stroke="currentColor" strokeWidth="1.5" d="M2 1l8 8 8-8" />
        </svg>
      </span>
    </button>
  );
}
