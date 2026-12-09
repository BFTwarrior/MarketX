export const CHART_VALUE_TOOLTIP_LONG_PRESS_MS = 500;
export const CHART_VALUE_TOOLTIP_MOVE_TOLERANCE = 8;

export function didLongPressMoveTooFar(
  start: { x: number; y: number },
  current: { x: number; y: number },
): boolean {
  return Math.hypot(current.x - start.x, current.y - start.y) > CHART_VALUE_TOOLTIP_MOVE_TOLERANCE;
}

export function isChartValueTooltipCursor(tool: string): boolean {
  return tool === "crosshair" || tool === "dotCursor" || tool === "cursor";
}
