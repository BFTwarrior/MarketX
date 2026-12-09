export type TooltipPlacement = "bottom" | "right" | "left" | "top";

const GAP = 4;
const VIEWPORT_MARGIN = 8;

/**
 * Compute viewport-clamped fixed coordinates for a floating tooltip anchored to
 * a trigger rect. Extracted into a React-free module so Node unit tests can
 * verify placement without compiling JSX.
 */
export function computeTooltipPosition(
  anchor: { left: number; right: number; top: number; bottom: number; width: number; height: number },
  tooltip: { width: number; height: number },
  placement: TooltipPlacement,
  viewport: { width: number; height: number },
): { left: number; top: number } {
  let left = anchor.left + anchor.width / 2 - tooltip.width / 2;
  let top = anchor.bottom + GAP;

  if (placement === "top") {
    top = anchor.top - tooltip.height - GAP;
  } else if (placement === "right") {
    left = anchor.right + GAP;
    top = anchor.top + anchor.height / 2 - tooltip.height / 2;
  } else if (placement === "left") {
    left = anchor.left - tooltip.width - GAP;
    top = anchor.top + anchor.height / 2 - tooltip.height / 2;
  }

  const maxLeft = Math.max(VIEWPORT_MARGIN, viewport.width - tooltip.width - VIEWPORT_MARGIN);
  const maxTop = Math.max(VIEWPORT_MARGIN, viewport.height - tooltip.height - VIEWPORT_MARGIN);

  return {
    left: Math.min(Math.max(VIEWPORT_MARGIN, left), maxLeft),
    top: Math.min(Math.max(VIEWPORT_MARGIN, top), maxTop),
  };
}
