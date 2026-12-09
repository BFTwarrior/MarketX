"use client";

import type { Point } from "@/types";
import { getFrameClientRect } from "./FrameRectCache";

/**
 * Pointer and hit-testing utilities for the drawing interaction state machine.
 *
 * `shouldRecordContinuousPoint` decides whether a freehand sample is far enough
 * from the previous one to be worth keeping (2 px in screen space, not data
 * space — so it stays correct at any zoom).
 *
 * The two DOM helpers exist because a floating chart-UI surface (drawing
 * toolbar, tool flyout, context menu) overlays the canvas. A click there must
 * not be treated as a chart click, or an armed single-click tool would create a
 * phantom drawing underneath the menu before the button's own onClick runs.
 * Coordinate-based `isOverCanvas` cannot tell those apart, so we test the event
 * target's DOM ancestry.
 *
 * Rule for future work: pure functions only — no machine state, no React.
 */

export function shouldRecordContinuousPoint(
  prev: Point | undefined,
  next: Point,
  toX: (time: number) => number | null,
  toY: (price: number) => number | null,
): boolean {
  if (!prev) return true;
  const x0 = toX(prev.time);
  const y0 = toY(prev.price);
  const x1 = toX(next.time);
  const y1 = toY(next.price);
  if (x0 == null || y0 == null || x1 == null || y1 == null) return true;
  return Math.hypot(x1 - x0, y1 - y0) >= 2;
}

export function withPointerPressure(point: Point, event: PointerEvent): Point {
  return event.pointerType === "pen" && Number.isFinite(event.pressure)
    ? { ...point, pressure: Math.max(0, Math.min(1, event.pressure)) }
    : point;
}

export function coalescedPointerSamples(event: PointerEvent): readonly PointerEvent[] {
  try {
    const samples = event.getCoalescedEvents?.();
    if (samples?.length) return samples;
  } catch {
    // Some embedded browsers expose the method without allowing it to run.
  }
  return [event];
}

export function latestPointerSample(event: PointerEvent): PointerEvent {
  const samples = coalescedPointerSamples(event);
  return samples[samples.length - 1] ?? event;
}

/** True if the event originated inside a floating chart-UI surface that
 *  overlays the canvas (drawing settings toolbar + popovers, the left
 *  toolbar's tool flyout, context menus). Such clicks must NOT be treated as
 *  chart clicks — otherwise an armed single-click tool (e.g. horizontal ray)
 *  would create a phantom drawing under the menu before the button's own
 *  onClick runs. Coordinate-based `isOverCanvas` can't tell these apart, so we
 *  test the event target's DOM ancestry. */
export function isOverDrawingUI(e: PointerEvent | MouseEvent): boolean {
  const t = e.target as HTMLElement | null;
  return !!t?.closest?.("[data-drawing-toolbar],[data-chart-ui]");
}

export function isOverCanvas(
  e: PointerEvent | MouseEvent,
  canvas: HTMLCanvasElement,
): boolean {
  const r = getFrameClientRect(canvas);
  return (
    e.clientX >= r.left &&
    e.clientX <= r.right &&
    e.clientY >= r.top &&
    e.clientY <= r.bottom
  );
}
