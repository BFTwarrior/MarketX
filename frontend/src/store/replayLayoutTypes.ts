import type { Timeframe } from "../types";
import type { ChartLayoutPreset } from "../components/chart/chartLayoutGeometry";
export type { ChartLayoutPreset } from "../components/chart/chartLayoutGeometry";

export type ReplayLayoutMode = "single_chart" | "all_charts";
export type ChartSyncOptionKey =
  | "symbol"
  | "timeframe"
  | "crosshair"
  | "time"
  | "dateRange";

export type ChartSyncOptions = Record<ChartSyncOptionKey, boolean>;

export const DEFAULT_CHART_SYNC_OPTIONS: ChartSyncOptions = {
  symbol: false,
  timeframe: false,
  crosshair: true,
  time: false,
  dateRange: false,
};

export interface ChartPaneState {
  /** Stable identity used by saved layouts and per-chart drawing scopes. */
  id: string;
  slot: number;
  symbol: string;
  timeframe: Timeframe;
  /** Hidden panes are retained; this distinguishes them from never-created panes. */
  initialized: boolean;
}

export interface ActiveChartSelection {
  symbol: string;
  timeframe: Timeframe;
}

export interface ChartSymbolDropPreview {
  slot: number;
  symbol: string;
}

export interface PersistedChartWorkspaceLayout {
  version: 1;
  chartLayoutPreset: ChartLayoutPreset;
  replayLayoutMode: ReplayLayoutMode;
  chartPanes: ChartPaneState[];
  activeChartSlot: number;
  /** Alert presentation ownership is layout-specific, while alert evaluation remains account-wide. */
  alertChartOwners: Record<string, string>;
  chartSyncOptions?: ChartSyncOptions;
}

export const MAX_CHART_PANES = 4;
