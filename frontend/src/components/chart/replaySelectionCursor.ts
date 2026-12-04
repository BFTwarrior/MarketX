import type { IChartApi } from "lightweight-charts";

/** Resolve the DOM root that owns this chart instance, never a sibling pane. */
export function replaySelectionCursorRoot(
  chart: Pick<IChartApi, "chartElement"> | null,
): HTMLElement | null {
  return chart?.chartElement().closest<HTMLElement>(
    '[data-testid="price-chart-root"]',
  ) ?? null;
}
