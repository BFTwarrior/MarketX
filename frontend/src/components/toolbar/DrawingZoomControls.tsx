"use client";

import { getMainChart } from "@/components/chart/chartRegistry";
import { DrawingRailButton } from "./DrawingRailControl";

export const MIN_BAR_SPACING = 2;
export const MAX_BAR_SPACING = 50;
const ZOOM_FACTOR = 1.2;

export function getZoomedLogicalRange(
  range: { from: number; to: number },
  currentBarSpacing: number,
  direction: "in" | "out",
) {
  if (
    !Number.isFinite(range.from) ||
    !Number.isFinite(range.to) ||
    range.to <= range.from
  ) return range;
  const normalizedSpacing = Number.isFinite(currentBarSpacing)
    ? Math.min(MAX_BAR_SPACING, Math.max(MIN_BAR_SPACING, currentBarSpacing))
    : MIN_BAR_SPACING;
  const barSpacing = Math.min(
    MAX_BAR_SPACING,
    Math.max(
      MIN_BAR_SPACING,
      normalizedSpacing * (direction === "in" ? ZOOM_FACTOR : 1 / ZOOM_FACTOR),
    ),
  );
  const center = (range.from + range.to) / 2;
  const width = (range.to - range.from) * normalizedSpacing / barSpacing;
  return {
    from: center - width / 2,
    to: center + width / 2,
  };
}

/**
 * Zoom the main chart around the centre of its plot area.
 *
 * The drawing rail mounts OUTSIDE the ChartContext provider (it is the
 * terminal's left rail while the provider lives inside PriceChart), so a
 * `useChartCtx()` lookup here is always null. Read the module-level registry
 * handle instead — the same escape hatch `resetChartView()` uses.
 *
 * Programmatic viewport writes are not reliable here: `setVisibleLogicalRange`
 * and `applyOptions({ barSpacing })` are accepted by the API but leave the
 * rendered range untouched (measured: write counters advance, from/to stay
 * identical), while real wheel input applies immediately. So the buttons
 * synthesise the wheel gesture the chart already honours, anchored at the
 * plot centre so zoom stays centred like TradingView's.
 */
const WHEEL_DELTA_STEP = 320;

export function zoomMainChart(direction: "in" | "out"): boolean {
  const chart = getMainChart();
  const chartEl = chart?.chartElement();
  if (!chart || !chartEl) return false;
  const canvas = chartEl.querySelector("canvas");
  if (!canvas) return false;

  const rect = chartEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;

  // LWC maps wheel-up (negative deltaY) to zoom-in.
  canvas.dispatchEvent(
    new WheelEvent("wheel", {
      deltaY: direction === "in" ? -WHEEL_DELTA_STEP : WHEEL_DELTA_STEP,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
      bubbles: true,
      cancelable: true,
    }),
  );
  return true;
}

export function DrawingZoomControls() {
  return (
    <div className="flex shrink-0 flex-col" data-drawing-zoom-controls>
      <DrawingRailButton
        label="放大"
        tooltip="放大"
        onClick={() => zoomMainChart("in")}
      >
        <svg width="28" height="28" viewBox="0 0 28 28" fill="currentColor" aria-hidden="true">
          <path d="M17.646 18.354l4 4 .708-.708-4-4zM12.5 21a8.5 8.5 0 1 1 0-17 8.5 8.5 0 0 1 0 17zm0-1a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM9 13h7v-1H9zM13 16V9h-1v7z" />
        </svg>
      </DrawingRailButton>
    </div>
  );
}
