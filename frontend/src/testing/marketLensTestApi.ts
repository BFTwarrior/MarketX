export type MarketLensReadinessState =
  | "pending"
  | "loading"
  | "ready"
  | "error"
  | "empty"
  | "unavailable";

export type MarketLensReadinessComponent =
  | "appShell"
  | "chart"
  | "history"
  | "drawing"
  | "replay";

export interface MarketLensReadinessSnapshot {
  service: "marketlens";
  apiVersion: 1;
  appShell: MarketLensReadinessState;
  chart: MarketLensReadinessState;
  history: MarketLensReadinessState;
  drawing: MarketLensReadinessState;
  replay: MarketLensReadinessState;
  historyError: string | null;
  harnesses: { chart: boolean; drawing: boolean; replay: boolean };
}

export interface MarketLensBrowserTestApi {
  readonly version: 1;
  snapshot(): MarketLensReadinessSnapshot;
  getHarnesses(): { chart: unknown | null; drawing: unknown | null; replay: unknown | null };
  waitFor(
    component: MarketLensReadinessComponent,
    options?: {
      state?: MarketLensReadinessState | readonly MarketLensReadinessState[];
      timeoutMs?: number;
      pollIntervalMs?: number;
    },
  ): Promise<MarketLensReadinessSnapshot>;
}

export function createMarketLensBrowserTestApi(
  readSnapshot: () => MarketLensReadinessSnapshot,
): MarketLensBrowserTestApi {
  return {
    version: 1,
    snapshot: readSnapshot,
    getHarnesses: readHarnesses,
    async waitFor(component, options = {}) {
      const expectedStates = options.state == null
        ? ["ready"]
        : Array.isArray(options.state)
          ? options.state
          : [options.state];
      const expected = expectedStates.length === 1
        ? expectedStates[0]
        : `one of [${expectedStates.join(", ")}]`;
      const timeoutMs = Math.max(0, options.timeoutMs ?? 10_000);
      const pollIntervalMs = Math.max(1, options.pollIntervalMs ?? 50);
      const startedAt = Date.now();
      let current = readSnapshot();

      while (!expectedStates.includes(current[component])) {
        if (current[component] === "error" && !expectedStates.includes("error")) {
          const detail = current.historyError ? `: ${current.historyError}` : "";
          throw new Error(
            `MarketLens ${component} entered error while waiting for ${expected}${detail}. ` +
              `Snapshot: ${JSON.stringify(current)}`,
          );
        }
        const elapsed = Date.now() - startedAt;
        if (elapsed >= timeoutMs) {
          const error = current.historyError ? `; historyError: ${current.historyError}` : "";
          throw new Error(
            `Timed out waiting for ${component} to be ${expected} after ${timeoutMs}ms. ` +
              `Last state: ${current[component]}. Snapshot: ${JSON.stringify(current)}${error}`,
          );
        }
        await new Promise<void>((resolve) => setTimeout(resolve, Math.min(pollIntervalMs, timeoutMs - elapsed)));
        current = readSnapshot();
      }

      return current;
    },
  };
}

function stateFrom(value: string | undefined, fallback: MarketLensReadinessState): MarketLensReadinessState {
  if (value === "pending" || value === "loading" || value === "ready" || value === "error" || value === "empty" || value === "unavailable") {
    return value;
  }
  return fallback;
}

function browserWindow() {
  if (typeof window === "undefined") return null;
  return window as typeof window & {
    __chartInteractionTest?: unknown;
    __drawingInteractionTest?: unknown;
    __replaySelectionTest?: unknown;
  };
}

function readHarnesses() {
  const browser = browserWindow();
  return {
    chart: browser?.__chartInteractionTest ?? null,
    drawing: browser?.__drawingInteractionTest ?? null,
    replay: browser?.__replaySelectionTest ?? null,
  };
}

export function readMarketLensReadinessSnapshot(): MarketLensReadinessSnapshot {
  const browser = browserWindow();
  const body = typeof document === "undefined" ? null : document.body;
  const chartNode = typeof document === "undefined"
    ? null
    : document.querySelector<HTMLElement>('[data-chart-id="main"]');
  const chartHarness = Boolean(browser?.__chartInteractionTest);
  const drawingHarness = Boolean(browser?.__drawingInteractionTest);
  const replayHarness = Boolean(browser?.__replaySelectionTest);
  const historyError = chartNode?.dataset.chartHistoryError || null;
  const chart = stateFrom(chartNode?.dataset.chartState, chartHarness ? "ready" : "pending");
  const history = stateFrom(
    chartNode?.dataset.chartHistoryState,
    historyError ? "error" : chartNode ? "pending" : "pending",
  );

  return {
    service: "marketlens",
    apiVersion: 1,
    appShell: stateFrom(body?.dataset.marketlensAppShell, "pending"),
    chart,
    history,
    drawing: drawingHarness ? "ready" : chart === "ready" ? "unavailable" : "pending",
    replay: replayHarness ? "ready" : chart === "ready" ? "unavailable" : "pending",
    historyError,
    harnesses: { chart: chartHarness, drawing: drawingHarness, replay: replayHarness },
  };
}

export function installMarketLensBrowserTestApi(): () => void {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return () => {};
  const browser = window as typeof window & { __marketLensTest?: MarketLensBrowserTestApi };
  const api = createMarketLensBrowserTestApi(readMarketLensReadinessSnapshot);
  browser.__marketLensTest = api;
  document.body.dataset.marketlensAppShell = "ready";
  return () => {
    if (browser.__marketLensTest === api) delete browser.__marketLensTest;
    delete document.body.dataset.marketlensAppShell;
  };
}
