/** Axis-aligned rectangle in CSS pixels, relative to the visual viewport. */
export interface ViewportRect {
  left: number;
  top: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

/** A point in CSS pixels. */
export interface FloatingPoint {
  x: number;
  y: number;
}

/** The box size of a floating element. */
export interface FloatingSize {
  width: number;
  height: number;
}

/**
 * Fixed overlays need the visual viewport on touch devices. The layout viewport does
 * not shrink with the on-screen keyboard and can leave menus/dialog controls
 * underneath it.
 *
 * Falls back to a zero rect during SSR so callers never have to null-check.
 */
export function getViewportRect(): ViewportRect {
  if (typeof window === "undefined") {
    return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
  }

  const visual = window.visualViewport;
  const left = visual?.offsetLeft ?? 0;
  const top = visual?.offsetTop ?? 0;
  const width = visual?.width ?? window.innerWidth;
  const height = visual?.height ?? window.innerHeight;

  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  };
}

/**
 * Keeps a floating element of `size` fully inside `viewport`, inset by
 * `padding` on every edge.
 *
 * The upper bounds use `Math.max(minX, ...)` so that an element larger than the
 * viewport still lands on the top/left edge instead of being pushed off-screen
 * by an inverted bound.
 */
export function clampFloatingPoint(
  point: FloatingPoint,
  size: FloatingSize,
  viewport: ViewportRect,
  padding = 8,
): FloatingPoint {
  const minX = viewport.left + padding;
  const minY = viewport.top + padding;
  const maxX = Math.max(minX, viewport.right - size.width - padding);
  const maxY = Math.max(minY, viewport.bottom - size.height - padding);

  return {
    x: Math.min(Math.max(point.x, minX), maxX),
    y: Math.min(Math.max(point.y, minY), maxY),
  };
}
