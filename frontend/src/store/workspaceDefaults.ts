/**
 * Right-hand dock width, measured on TradingView Desktop 3.4.1.
 *
 * TradingView puts the watchlist AND the alerts panel in the SAME 302px
 * `.widgetbar-pages` column, so switching between them does not move the chart
 * by a single pixel. Our right sidebar is resizable, so the *default* has to
 * match the alerts panel exactly — otherwise the chart jumps by the difference
 * (it used to jump 23px, because the sidebar defaulted to 320).
 */
export const RIGHT_SIDE_PANEL_WIDTH = 302;

/**
 * Divider between the chart column and the right dock. TradingView leaves a 4px
 * gutter there (measured over CDP: `.layout__area--center` ends at 1570, the
 * docked panel starts at 1574). Both our resizer and our non-interactive spacer
 * use this one width so the two right-dock states stay pixel-identical.
 */
export const RIGHT_DIVIDER_WIDTH = 4;

export const DEFAULT_PANELS = {
  right: RIGHT_SIDE_PANEL_WIDTH,
  bottom: 240,
  left: 52,
} as const;

export const DEFAULT_UI_SETTINGS = {
  // The product boots on the light workspace: a single white chart surface with
  // white chrome, matching TradingView's default light chart.
  theme: "light",
  panels: DEFAULT_PANELS,
  // Replay is no longer a bottom-dock tab: TradingView drives it from the top
  // toolbar and an in-chart control bar, so the dock opens on a workspace tab.
  bottomTab: "journal",
  rightOpen: true,
  rightPanelTab: "watchlist",
  bottomOpen: false,
  fullscreen: false,
  alertCenterOpen: false,
  gridVisible: true,
} as const;

export const DEFAULT_SMC_SETTINGS = {
  structure: false,
  fvg: false,
  orderBlocks: false,
  liquidity: false,
  displacement: false,
  sessions: false,
  killzones: false,
  swings: false,
} as const;
