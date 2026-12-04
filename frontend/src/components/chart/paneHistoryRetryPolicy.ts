export const PANE_HISTORY_RETRY_DELAYS_MS = [600, 1_800, 4_000, 10_000, 30_000] as const;
export const PANE_HISTORY_MAX_ATTEMPTS = PANE_HISTORY_RETRY_DELAYS_MS.length + 1;

/** One-based failed-attempt count; null means the retry budget is exhausted. */
export function paneHistoryRetryDelayMs(failedAttempts: number, paneSlot = 0): number | null {
  if (!Number.isInteger(failedAttempts) || failedAttempts < 1 || failedAttempts >= PANE_HISTORY_MAX_ATTEMPTS) {
    return null;
  }
  const slotJitter = Number.isInteger(paneSlot) && paneSlot > 0 ? paneSlot * 125 : 0;
  return PANE_HISTORY_RETRY_DELAYS_MS[failedAttempts - 1] + slotJitter;
}
