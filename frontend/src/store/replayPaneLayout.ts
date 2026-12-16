import { parseTimeframe, type Timeframe } from "../types";
import {
  chartLayoutGeometry,
  type ChartLayoutPreset,
} from "../components/chart/chartLayoutGeometry";
import {
  MAX_CHART_PANES,
  type ActiveChartSelection,
  type ChartPaneState,
} from "./replayLayoutTypes";

const DEFAULT_TIMEFRAME: Timeframe = "15m";

export function isTimeframe(value: unknown): value is Timeframe {
  return typeof value === "string" && parseTimeframe(value) !== null;
}

function paneId(slot: number): string {
  return slot === 0 ? "main" : `chart-${slot + 1}`;
}

export function createInitialChartPanes(): ChartPaneState[] {
  return Array.from({ length: MAX_CHART_PANES }, (_, slot) => ({
    id: paneId(slot),
    slot,
    symbol: "",
    timeframe: DEFAULT_TIMEFRAME,
    initialized: false,
  }));
}

export function chartCountForPreset(preset: ChartLayoutPreset): number {
  return chartLayoutGeometry(preset).count;
}

export function visibleChartSlots(preset: ChartLayoutPreset): number[] {
  return Array.from({ length: chartCountForPreset(preset) }, (_, slot) => slot);
}

export function normalizeChartPanes(
  panes: readonly Partial<ChartPaneState>[] | null | undefined,
  fallback: ActiveChartSelection,
): ChartPaneState[] {
  const sourceRows = Array.isArray(panes) ? panes : [];
  const bySlot = new Map(
    sourceRows
      .filter(
        (pane): pane is Partial<ChartPaneState> =>
          Boolean(pane) &&
          typeof pane === "object" &&
          Number.isInteger((pane as Partial<ChartPaneState>).slot),
      )
      .map((pane) => [Number(pane.slot), pane]),
  );
  const usedIds = new Set<string>();

  return Array.from({ length: MAX_CHART_PANES }, (_, slot) => {
    const source = bySlot.get(slot);
    const requestedId =
      typeof source?.id === "string" ? source.id.trim() : "";
    let id = requestedId && !usedIds.has(requestedId) ? requestedId : paneId(slot);
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${paneId(slot)}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);
    const sourceSymbol =
      typeof source?.symbol === "string" ? source.symbol.trim() : "";
    const symbol = sourceSymbol || fallback.symbol.trim();
    const timeframe = isTimeframe(source?.timeframe)
      ? source.timeframe
      : fallback.timeframe;
    return {
      id,
      slot,
      symbol,
      timeframe,
      initialized:
        typeof source?.initialized === "boolean"
          ? source.initialized
          : Boolean(symbol),
    };
  });
}

export function updatePaneSelection(
  panes: readonly ChartPaneState[],
  slot: number,
  selection: ActiveChartSelection,
): ChartPaneState[] {
  const normalized = normalizeChartPanes(panes, selection);
  return normalized.map((pane) =>
    pane.slot === slot
      ? {
          ...pane,
          symbol: selection.symbol.trim(),
          timeframe: selection.timeframe,
          initialized: Boolean(selection.symbol.trim()),
        }
      : pane,
  );
}

export function initializePanesForPreset(
  panes: readonly ChartPaneState[],
  preset: ChartLayoutPreset,
  activeSlot: number,
): ChartPaneState[] {
  const normalized = normalizeChartPanes(panes, {
    symbol: "",
    timeframe: DEFAULT_TIMEFRAME,
  });
  const active = normalized.find((pane) => pane.slot === activeSlot) ?? normalized[0]!;
  const source = active.initialized
    ? active
    : normalized.find((pane) => pane.initialized) ?? active;
  const visible = new Set(visibleChartSlots(preset));

  return normalized.map((pane) =>
    visible.has(pane.slot) && !pane.initialized
      ? {
          ...pane,
          symbol: source.symbol,
          timeframe: source.timeframe,
          initialized: source.initialized,
        }
      : pane,
  );
}
