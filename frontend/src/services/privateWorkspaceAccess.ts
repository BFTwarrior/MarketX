import type { AuthStatus } from "@/store/authStore";
import type { BottomTab, RightPanelTab } from "@/store/uiStore";

/**
 * Indicator-browser categories. The browser mirrors TradingView's three-source
 * model with the parts MarketLens actually ships: official built-ins (technical
 * indicators + SMC overlays), publicly shared featured scripts, and the private
 * Pine workspace (favorites + my scripts).
 */
export type IndicatorBrowserTab =
  | "technicals"
  | "smc"
  | "featured"
  | "favorites"
  | "myScripts";

// The dock no longer owns Replay (it lives in the top toolbar and the in-chart
// control bar). Logs is the only tab backed purely by local state, so it is the
// one surface an anonymous visitor keeps.
const PUBLIC_BOTTOM_TABS = new Set<BottomTab>(["logs"]);

// Pine is the only right-sidebar tab that needs the private workspace service.
const PUBLIC_RIGHT_PANEL_TABS = new Set<RightPanelTab>([
  "watchlist",
  "objects",
  "data",
]);

export function canUsePrivatePineWorkspace(authStatus: AuthStatus): boolean {
  return authStatus === "authed";
}

export function canShowPineSourceControls(authStatus: AuthStatus): boolean {
  return canUsePrivatePineWorkspace(authStatus);
}

export function canShowUserFavoriteControls(authStatus: AuthStatus): boolean {
  return canUsePrivatePineWorkspace(authStatus);
}

export function visibleIndicatorBrowserTabs(
  authStatus: AuthStatus,
): IndicatorBrowserTab[] {
  return canUsePrivatePineWorkspace(authStatus)
    ? ["technicals", "smc", "featured", "favorites", "myScripts"]
    : ["technicals", "smc", "featured"];
}

export function visibleBottomPanelTabs(
  tabs: readonly { key: BottomTab; label: string }[],
  authStatus: AuthStatus,
): { key: BottomTab; label: string }[] {
  if (canUsePrivatePineWorkspace(authStatus)) return [...tabs];
  return tabs.filter((tab) => PUBLIC_BOTTOM_TABS.has(tab.key));
}

export function fallbackBottomTabForAuth(
  tab: BottomTab,
  authStatus: AuthStatus,
): BottomTab {
  if (canUsePrivatePineWorkspace(authStatus)) return tab;
  return PUBLIC_BOTTOM_TABS.has(tab) ? tab : "logs";
}

export function visibleRightPanelTabs(
  tabs: readonly { key: RightPanelTab; label: string }[],
  authStatus: AuthStatus,
): { key: RightPanelTab; label: string }[] {
  if (canUsePrivatePineWorkspace(authStatus)) return [...tabs];
  return tabs.filter((tab) => PUBLIC_RIGHT_PANEL_TABS.has(tab.key));
}

/**
 * A persisted right-sidebar tab may point at Pine after the session is gone.
 * Fall back to the watchlist instead of rendering an empty right pane.
 */
export function fallbackRightPanelTabForAuth(
  tab: RightPanelTab,
  authStatus: AuthStatus,
): RightPanelTab {
  if (canUsePrivatePineWorkspace(authStatus)) return tab;
  return PUBLIC_RIGHT_PANEL_TABS.has(tab) ? tab : "watchlist";
}
