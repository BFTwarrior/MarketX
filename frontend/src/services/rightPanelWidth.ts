import { clamp } from "../utils/math";
import type { PanelSizes, RightPanelTab } from "../store/uiStore";
import { RIGHT_SIDE_PANEL_WIDTH } from "../store/workspaceDefaults";

/**
 * Right-sidebar width policy.
 *
 * The watchlist/object-tree/data tabs keep the historical 220–460px range.
 * Pine needs a wider, taller-feeling column so its code line and toolbar stay
 * usable, so it gets a 320–720px range. Keeping the policy in one module makes
 * the resizer bounds, the store clamp and the persisted-state normalization
 * agree with each other.
 *
 * NOTE: the alerts panel shares `panels.right` with the watchlist (default
 * `RIGHT_SIDE_PANEL_WIDTH` = 302, TradingView's measured widgetbar column) so
 * switching between them normally cannot move the chart. That shared slot is
 * NOT always a sidebar width though: while the Pine tab is active it holds the
 * half-screen Pine width (~922px at a 1920px viewport), which is why
 * `resolveAlertPanelWidth` below must not read it blindly.
 */
export const RIGHT_PANEL_WIDTH = {
  min: 220,
  max: 460,
  pineMin: 420,
  pineMax: 1120,
} as const;

export interface RightPanelWidthBounds {
  min: number;
  max: number;
}

export function rightPanelWidthBounds(tab: RightPanelTab): RightPanelWidthBounds {
  return tab === "pine"
    ? { min: RIGHT_PANEL_WIDTH.pineMin, max: RIGHT_PANEL_WIDTH.pineMax }
    : { min: RIGHT_PANEL_WIDTH.min, max: RIGHT_PANEL_WIDTH.max };
}

export function clampRightPanelWidth(
  width: number,
  tab: RightPanelTab,
): number {
  const { min, max } = rightPanelWidthBounds(tab);
  return clamp(width, min, max);
}

/**
 * Clamp a panel-size write coming from the resizer (or any other caller).
 * Only the right sidebar has a tab-dependent range; the other panel sizes keep
 * their caller-provided values and their own resizer bounds.
 */
export function clampPanelSize(
  key: keyof PanelSizes,
  size: number,
  tab: RightPanelTab,
): number {
  return key === "right" ? clampRightPanelWidth(size, tab) : size;
}

/** The alerts column is a sidebar surface, so it uses the non-Pine bounds. */
export function alertPanelWidthBounds(): RightPanelWidthBounds {
  return { min: RIGHT_PANEL_WIDTH.min, max: RIGHT_PANEL_WIDTH.max };
}

export function clampAlertPanelWidth(width: number): number {
  const { min, max } = alertPanelWidthBounds();
  return clamp(width, min, max);
}

/**
 * Width of the docked alerts column.
 *
 * The alerts panel is not a `RightPanelTab`, so it must never inherit the Pine
 * column width. `panels.right` is only a sidebar width while a non-Pine tab is
 * active; on Pine it holds the half-screen editor width (~922px at a 1920px
 * viewport), which rendered the alerts panel 926px wide (922 + 4px divider) and
 * made its divider feel dead, because writes clamped to the 420px Pine minimum.
 *
 * When Pine is active the column falls back to the remembered non-Pine sidebar
 * width and finally to TradingView's measured 302px column.
 */
export function resolveAlertPanelWidth(
  rightWidth: number,
  tab: RightPanelTab,
  rememberedSidebarWidth?: number | null,
): number {
  if (tab !== "pine") return clampAlertPanelWidth(rightWidth);
  return clampAlertPanelWidth(rememberedSidebarWidth ?? RIGHT_SIDE_PANEL_WIDTH);
}

/**
 * Default Pine split width on open: matches TradingView's half-screen layout
 * (~920px on a 1920px viewport) clamped to the Pine width bounds.
 */
export function defaultPineRightPanelWidth(viewportWidth = 1920): number {
  const target = Math.round(viewportWidth * 0.48);
  return Math.max(RIGHT_PANEL_WIDTH.pineMin, Math.min(RIGHT_PANEL_WIDTH.pineMax, target));
}
