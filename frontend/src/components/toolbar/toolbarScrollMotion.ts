export const TOOLBAR_SCROLL_START_DELAY_MS = 75;
export const TOOLBAR_SCROLL_RUN_MS = 310;

export function toolbarScrollProgress(elapsedMs: number) {
  return Math.min(
    1,
    Math.max(
      0,
      (elapsedMs - TOOLBAR_SCROLL_START_DELAY_MS) / TOOLBAR_SCROLL_RUN_MS,
    ),
  );
}

export function easeToolbarScroll(progress: number) {
  return progress < 0.5
    ? 4 * progress ** 3
    : 1 - (-2 * progress + 2) ** 3 / 2;
}
