export interface PaneHoverTimers {
  setTimeout(callback: () => void, delayMs: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface PaneHoverIntent {
  schedule(slot: number, options?: { immediate?: boolean }): void;
  cancel(): void;
  activateImmediately(slot: number): void;
}

export const PANE_HOVER_INTENT_DELAY_MS = 80;

export function createPaneHoverIntent(
  activate: (slot: number) => void,
  timers: PaneHoverTimers = {
    setTimeout: (callback, delay) => globalThis.setTimeout(callback, delay),
    clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
  },
): PaneHoverIntent {
  let pending: unknown | null = null;
  const cancel = () => {
    if (pending === null) return;
    timers.clearTimeout(pending);
    pending = null;
  };
  const activateImmediately = (slot: number) => {
    cancel();
    activate(slot);
  };

  return {
    schedule(slot, options) {
      cancel();
      if (options?.immediate) {
        activate(slot);
        return;
      }
      pending = timers.setTimeout(() => {
        pending = null;
        activate(slot);
      }, PANE_HOVER_INTENT_DELAY_MS);
    },
    cancel,
    activateImmediately,
  };
}
