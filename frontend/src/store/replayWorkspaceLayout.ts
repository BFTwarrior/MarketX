import {
  isKnownChartLayoutPreset,
  type ChartLayoutPreset,
} from "../components/chart/chartLayoutGeometry";
import {
  DEFAULT_CHART_SYNC_OPTIONS,
  type ActiveChartSelection,
  type ChartPaneState,
  type ChartSyncOptions,
  type ChartSyncOptionKey,
  type PersistedChartWorkspaceLayout,
} from "./replayLayoutTypes";
import {
  initializePanesForPreset,
  normalizeChartPanes,
  visibleChartSlots,
} from "./replayPaneLayout";

function isChartLayoutPreset(value: unknown): value is ChartLayoutPreset {
  return isKnownChartLayoutPreset(value);
}

function normalizeAlertChartOwners(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const owners: Record<string, string> = {};
  for (const [alertId, chartId] of Object.entries(value)) {
    const normalizedAlertId = alertId.trim();
    const normalizedChartId =
      typeof chartId === "string" ? chartId.trim() : "";
    if (normalizedAlertId && normalizedChartId) {
      owners[normalizedAlertId] = normalizedChartId;
    }
  }
  return owners;
}

export function normalizeChartSyncOptions(value: unknown): ChartSyncOptions {
  const source = value && typeof value === "object" && !Array.isArray(value)
    ? value as Partial<Record<ChartSyncOptionKey, unknown>>
    : {};
  return {
    symbol: typeof source.symbol === "boolean" ? source.symbol : DEFAULT_CHART_SYNC_OPTIONS.symbol,
    timeframe: typeof source.timeframe === "boolean" ? source.timeframe : DEFAULT_CHART_SYNC_OPTIONS.timeframe,
    crosshair: typeof source.crosshair === "boolean" ? source.crosshair : DEFAULT_CHART_SYNC_OPTIONS.crosshair,
    time: typeof source.time === "boolean" ? source.time : DEFAULT_CHART_SYNC_OPTIONS.time,
    dateRange: typeof source.dateRange === "boolean" ? source.dateRange : DEFAULT_CHART_SYNC_OPTIONS.dateRange,
  };
}

export function normalizeAlertChartOwnersForPanes(
  value: unknown,
  panes: readonly ChartPaneState[],
): Record<string, string> {
  const paneIds = new Set(panes.map((pane) => pane.id));
  return Object.fromEntries(
    Object.entries(normalizeAlertChartOwners(value)).filter(([, chartId]) =>
      paneIds.has(chartId),
    ),
  );
}

export function normalizePersistedChartWorkspaceLayout(
  value: unknown,
  fallback: ActiveChartSelection,
): PersistedChartWorkspaceLayout | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const source = value as Partial<PersistedChartWorkspaceLayout>;
  if (source.version !== 1 || !isChartLayoutPreset(source.chartLayoutPreset)) {
    return null;
  }
  const chartLayoutPreset = source.chartLayoutPreset;
  const visible = visibleChartSlots(chartLayoutPreset);
  const requestedActive = Number.isInteger(source.activeChartSlot)
    ? Number(source.activeChartSlot)
    : 0;
  const activeChartSlot = visible.includes(requestedActive)
    ? requestedActive
    : visible[0] ?? 0;
  const chartPanes = initializePanesForPreset(
    normalizeChartPanes(source.chartPanes, fallback),
    chartLayoutPreset,
    activeChartSlot,
  );
  return {
    version: 1,
    chartLayoutPreset,
    replayLayoutMode:
      source.replayLayoutMode === "all_charts" && chartLayoutPreset !== "single"
        ? "all_charts"
        : "single_chart",
    chartPanes,
    activeChartSlot,
    alertChartOwners: normalizeAlertChartOwnersForPanes(
      source.alertChartOwners,
      chartPanes,
    ),
    chartSyncOptions: normalizeChartSyncOptions(source.chartSyncOptions),
  };
}
