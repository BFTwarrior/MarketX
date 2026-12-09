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

type Direction = "left" | "right";

/**
 * TradingView-style horizontal scroll buttons for the top toolbar.
 *
 * The buttons use direct DOM updates so pointer and scroll movement do not
 * re-render the full terminal toolbar.
 */
export function TopToolbarScrollControls({
  viewportRef,
  leftOffset = 0,
}: {
  viewportRef: RefObject<HTMLDivElement | null>;
  leftOffset?: number;
}) {
  const leftRef = useRef<HTMLButtonElement>(null);
  const rightRef = useRef<HTMLButtonElement>(null);
  const hoveredRef = useRef(false);
  const activeRef = useRef<Direction | null>(null);
  const animationRef = useRef<number | null>(null);
  const paint = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const maxScrollLeft = viewport.scrollWidth - viewport.clientWidth;
    const available: Record<Direction, boolean> = {
      left: viewport.scrollLeft > 1,
      right: maxScrollLeft > 1 && viewport.scrollLeft < maxScrollLeft - 1,
    };
    for (const [direction, element] of [
      ["left", leftRef.current],
      ["right", rightRef.current],
    ] as const) {
      if (!element) continue;
      const shown = available[direction] && hoveredRef.current;
      element.dataset.visible = shown ? "true" : "false";
      element.dataset.active = activeRef.current === direction ? "true" : "false";
      element.style.pointerEvents = shown ? "auto" : "none";
      element.tabIndex = shown ? 0 : -1;
      element.setAttribute("aria-hidden", shown ? "false" : "true");
    }
  }, [viewportRef]);

  const scrollToolbar = useCallback((direction: Direction) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    if (animationRef.current !== null) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
    const maxScrollLeft = Math.max(
      0,
      viewport.scrollWidth - viewport.clientWidth,
    );
    const distance = Math.max(0, viewport.clientWidth - 24);
    const target = direction === "right"
      ? Math.min(maxScrollLeft, viewport.scrollLeft + distance)
      : Math.max(0, viewport.scrollLeft - distance);
    const start = viewport.scrollLeft;
    const delta = target - start;
    if (delta === 0) {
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
      viewport.scrollLeft = progress === 1
        ? target
        : start + delta * eased;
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
  }, [paint, viewportRef]);

  const syncHover = useCallback(() => {
    const viewport = viewportRef.current;
    const toolbar = viewport?.closest<HTMLElement>("[data-top-toolbar]");
    if (!toolbar) return;
    const x = Number(toolbar.dataset.pointerClientX);
    const y = Number(toolbar.dataset.pointerClientY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const rect = toolbar.getBoundingClientRect();
    const hovering =
      x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    if (hovering === hoveredRef.current) return;
    hoveredRef.current = hovering;
    paint();
  }, [paint, viewportRef]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    paint();
    viewport.addEventListener("scroll", paint, { passive: true });
    const resizeObserver = new ResizeObserver(paint);
    resizeObserver.observe(viewport);
    if (viewport.firstElementChild) {
      resizeObserver.observe(viewport.firstElementChild);
    }
    window.addEventListener("resize", paint);
    return () => {
      viewport.removeEventListener("scroll", paint);
      resizeObserver.disconnect();
      window.removeEventListener("resize", paint);
    };
  }, [paint, viewportRef]);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const viewport = viewportRef.current;
      const toolbar = viewport?.closest<HTMLElement>("[data-top-toolbar]");
      if (!toolbar) return;
      toolbar.dataset.pointerClientX = String(event.clientX);
      toolbar.dataset.pointerClientY = String(event.clientY);
      syncHover();
    };
    document.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      document.removeEventListener("pointermove", onPointerMove);
    };
  }, [syncHover, viewportRef]);

  useEffect(() => () => {
    if (animationRef.current !== null) {
      cancelAnimationFrame(animationRef.current);
    }
  }, []);

  return (
    <div
      className="top-toolbar-scroll-overlay"
      style={{ left: leftOffset }}
    >
      <ToolbarScrollButton
        buttonRef={leftRef}
        direction="left"
        onClick={() => scrollToolbar("left")}
      />
      <ToolbarScrollButton
        buttonRef={rightRef}
        direction="right"
        onClick={() => scrollToolbar("right")}
      />
    </div>
  );
}

function ToolbarScrollButton({
  buttonRef,
  direction,
  onClick,
}: {
  buttonRef: RefObject<HTMLButtonElement | null>;
  direction: Direction;
  onClick: () => void;
}) {
  const isLeft = direction === "left";
  return (
    <button
      ref={buttonRef}
      type="button"
      data-top-toolbar-scroll={direction}
      data-visible="false"
      aria-label={isLeft ? "Scroll toolbar left" : "Scroll toolbar right"}
      aria-hidden="true"
      tabIndex={-1}
      onClick={onClick}
      className={cn(
        "top-toolbar-scroll-button",
        isLeft
          ? "left-0 top-toolbar-scroll-from-left"
          : "right-0 top-toolbar-scroll-from-right",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "top-toolbar-scroll-icon-wrap flex items-center justify-center",
          isLeft ? "rotate-90" : "-rotate-90",
        )}
      >
        <svg
          width="20"
          height="10"
          viewBox="0 0 20 10"
          className="top-toolbar-scroll-icon"
        >
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            d="M2 1l8 8 8-8"
          />
        </svg>
      </span>
    </button>
  );
}
