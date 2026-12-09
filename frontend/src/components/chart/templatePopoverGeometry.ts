/**
 * Geometry for the drawing-settings template popover.
 *
 * The popover opens upward out of a dialog footer that sits inside a card with
 * `overflow-hidden`. Anything taller than the room above its trigger is clipped
 * at the card's top edge, which made saved-template rows unreachable in short
 * dialogs. These helpers keep that rule testable without mounting React.
 */

export const POPOVER_VIEWPORT_MARGIN = 8;
/** Below this the list is unusable, so the cap must never go under it. */
export const POPOVER_MIN_USABLE_HEIGHT = 48;

/**
 * Top edge of the nearest ancestor that clips overflow — the dialog card whose
 * `overflow-hidden` bounds an upward popover. Returns null when no ancestor
 * clips, in which case the viewport top is the caller's fallback.
 */
export function findClippingAncestorTop(element: HTMLElement): number | null {
  let node = element.parentElement;
  while (node) {
    const { overflowY } = getComputedStyle(node);
    if (
      overflowY === "hidden" ||
      overflowY === "clip" ||
      overflowY === "auto" ||
      overflowY === "scroll"
    ) {
      return node.getBoundingClientRect().top;
    }
    node = node.parentElement;
  }
  return null;
}

/**
 * Pixels an upward popover may occupy before it leaves its clipping ancestor.
 * `null` means "no clipping ancestor found" and lets the CSS own the height.
 */
export function templatePopoverAvailableHeight(
  triggerTop: number,
  clippingTop: number | null,
): number | null {
  if (clippingTop === null) return null;
  const usable = Math.floor(triggerTop - clippingTop - POPOVER_VIEWPORT_MARGIN);
  return Math.max(POPOVER_MIN_USABLE_HEIGHT, usable);
}
