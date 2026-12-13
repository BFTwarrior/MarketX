// MT5 serves history through one bridge slot. Serializing read-only pane loads
// avoids filling the backend's request queue when a saved 2x2 layout restores
// several cold symbol/timeframe pairs at once. Active-chart history keeps its
// independent, higher-priority path.
let paneHistoryQueue: Promise<void> = Promise.resolve();

export function isAbortError(error: unknown): boolean {
  if (!error) return false;
  if (error instanceof DOMException) return error.name === "AbortError";
  return (error as { name?: string }).name === "AbortError";
}

function abortError(): DOMException {
  return new DOMException("The pane history request was aborted", "AbortError");
}

export function waitForPaneHistoryRetry(delayMs: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(abortError());
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function enqueuePaneHistory<T>(
  signal: AbortSignal,
  task: () => Promise<T>,
): Promise<T> {
  const run = async () => {
    if (signal.aborted) throw abortError();
    return task();
  };
  const result = paneHistoryQueue.then(run, run);
  paneHistoryQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
