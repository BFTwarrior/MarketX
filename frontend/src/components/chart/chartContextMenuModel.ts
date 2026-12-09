export const CHART_MENU_METRICS = { width: 358, fontSize: 14, rowHeight: 32, separatorHeight: 13, radius: 6 } as const;
export const CHART_MENU_GROUPS = [
  ["reset"], ["copy", "paste"], ["alert", "sell", "buy", "order"],
  ["lockTime"], ["table", "objects", "templates"], ["settings"],
] as const;
export const CHART_MENU_SHORTCUTS: Readonly<Record<string, string>> = {
  reset: "Alt + R", paste: "Ctrl + V", alert: "Alt + A", sell: "Alt + Shift + S", order: "Shift + T",
};

/** A candle owns its bar column only between its rendered high and low. */
export function hitChartCandle(
  point: { x: number; y: number },
  candle: { x: number; highY: number; lowY: number; barSpacing: number },
): boolean {
  const { x, highY, lowY, barSpacing } = candle;
  if (![point.x, point.y, x, highY, lowY, barSpacing].every(Number.isFinite) || barSpacing <= 0) return false;
  const halfWidth = Math.max(1, Math.min(barSpacing / 2, barSpacing * 0.42 + 1));
  return Math.abs(point.x - x) <= halfWidth && point.y >= Math.min(highY, lowY) - 2 && point.y <= Math.max(highY, lowY) + 2;
}

/** Position the one-row template submenu next to its parent, within the viewport. */
export function chartTemplateSubmenuPosition(
  surface: { left: number; right: number; top: number },
  row: { top: number },
  viewport: { left: number; right: number; top: number; bottom: number },
): { left: number; top: number } {
  const width = 84;
  const height = 44;
  const padding = 8;
  const preferred = surface.right + width <= viewport.right - padding ? surface.right : surface.left - width;
  const x = Math.max(viewport.left + padding, Math.min(preferred, viewport.right - padding - width));
  const y = Math.max(viewport.top + padding, Math.min(row.top, viewport.bottom - padding - height));
  return { left: x - surface.left, top: y - surface.top };
}
