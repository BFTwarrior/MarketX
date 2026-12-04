"use client";

import { RightRailIcon } from "@/components/layout/RightRailIcon";
import { useHoverTooltip } from "@/components/ui/Tooltip";
import { useAtomValue, useSetAtom } from "jotai";
import { authStatusAtom } from "@/store/authStore";
import { chartSettingsDialogOpenAtom } from "@/store/chartSettingsStore";
import {
  alertCenterOpenAtom,
  rightOpenAtom,
  rightPanelTabAtom,
  setAlertCenterAtom,
  showRightPanelTabAtom,
  toggleAlertCenterAtom,
  toggleRightAtom,
} from "@/store/uiStore";
import { useI18n } from "@/hooks/useI18n";
import { canUsePrivatePineWorkspace } from "@/services/privateWorkspaceAccess";
import { cn } from "@/utils/cn";

/**
 * Chart-side shortcut rail.
 *
 * Geometry comes from TradingView's `widgetbar-tabs` (evidence:
 * `EVIDENCE-B3-right-rail-inputs.md`):
 *
 *   rail        45px wide, padding 0, no border            (ours was 48 + 1 border + py-1)
 *   button      44×44, radius 0 on the box                 (ours was radius 4)
 *   state       hover/active painted on `::before`,
 *               inset 3px, radius 8px                      (ours painted on the box)
 *   gap         2px between adjacent buttons
 *   divider     33×1 across the rail, inside a button gap  (missing entirely)
 *
 * The 45px rail leaves 0.5px either side of the 44px button; our old 48px rail
 * was the 44px button plus a 1px left border plus 3px of centring slack, which
 * pushed the whole rail 3px off the reference and made every button sit 1.5px
 * further from the edge.
 *
 * `ToolbarButton` already implements the `::before` state layer used by the top
 * toolbar, but its state colours and insets are top-bar specific (inset 2,
 * radius 6). The rail uses inset 3 / radius 8, so it gets a local button rather
 * than a variant prop — the two shells differ in every state value, and folding
 * them together would mean either a 4-value prop matrix or shared tokens that
 * are wrong for one of the two surfaces.
 */
export function RightToolRail() {
  const { t } = useI18n();
  const rightOpen = useAtomValue(rightOpenAtom);
  const rightPanelTab = useAtomValue(rightPanelTabAtom);
  const alertsOpen = useAtomValue(alertCenterOpenAtom);
  const authStatus = useAtomValue(authStatusAtom);
  const settingsOpen = useAtomValue(chartSettingsDialogOpenAtom);
  const showRightPanelTab = useSetAtom(showRightPanelTabAtom);
  const toggleRight = useSetAtom(toggleRightAtom);
  const setAlertCenter = useSetAtom(setAlertCenterAtom);
  const toggleAlertCenter = useSetAtom(toggleAlertCenterAtom);
  const setChartSettingsOpen = useSetAtom(chartSettingsDialogOpenAtom);

  const pineVisible = canUsePrivatePineWorkspace(authStatus);
  const openRightTab = (tab: "watchlist" | "objects" | "pine" | "data") => {
    if (alertsOpen) {
      setAlertCenter(false);
      showRightPanelTab(tab);
      return;
    }
    if (rightOpen && rightPanelTab === tab) toggleRight();
    else showRightPanelTab(tab);
  };

  return (
    <aside
      aria-label={t("rightRail.toolsLabel")}
      // 45px outer width with the 44px button centred leaves 0.5px a side — the
      // same slack TV has. `py-0.5` reproduces TV's symmetric 2px inset: its rail
      // starts at y=42 and the first button at y=44, the last one ending 2px
      // above the rail bottom.
      className="flex w-[45px] shrink-0 flex-col items-center gap-0.5 bg-terminal-panel py-0.5"
    >
      <RailButton
        testId="right-tool-watchlist"
        label={t("rightRail.watchlist")}
        title={t("rightRail.watchlist")}
        active={!alertsOpen && rightOpen && rightPanelTab === "watchlist"}
        onClick={() => openRightTab("watchlist")}
      >
        <RightRailIcon name="watchlist" />
      </RailButton>
      <RailButton
        testId="right-tool-alerts"
        label={t("rightRail.alerts")}
        title={t("rightRail.alerts")}
        shortcut="Alt + A"
        active={alertsOpen}
        onClick={toggleAlertCenter}
      >
        <RightRailIcon name="alerts" />
      </RailButton>
      <RailButton
        testId="right-tool-objects"
        label={t("rightRail.objectsAndData")}
        title={t("rightRail.objectsAndData")}
        active={!alertsOpen && rightOpen && rightPanelTab === "objects"}
        onClick={() => openRightTab("objects")}
      >
        <RightRailIcon name="objects" />
      </RailButton>
      {pineVisible && (
        <RailButton
          testId="right-tool-pine"
          label={t("rightRail.pineEditor")}
          title={t("rightRail.pineEditor")}
          active={!alertsOpen && rightOpen && rightPanelTab === "pine"}
          onClick={() => openRightTab("pine")}
        >
          <RightRailIcon name="pine" />
        </RailButton>
      )}
      <div className="flex-1" />
      <RailButton
        testId="right-tool-api"
        label={t("rightRail.apiSources")}
        title={t("rightRail.apiSources")}
        active={!alertsOpen && rightOpen && rightPanelTab === "data"}
        onClick={() => openRightTab("data")}
      >
        <RightRailIcon name="api" />
      </RailButton>
      {/* TradingView separates the last group with a 33×1 rule that spans the
          rail and sits in the 2px gap above the bottom button. */}
      <div aria-hidden="true" data-rail-divider className="h-px w-[33px] shrink-0 bg-toolbar-divider" />
      <RailButton
        testId="right-tool-settings"
        label={t("rightRail.chartSettings")}
        title={t("rightRail.chartSettings")}
        active={settingsOpen}
        onClick={() => setChartSettingsOpen(true)}
      >
        <RightRailIcon name="settings" />
      </RailButton>
    </aside>
  );
}

function RailButton({
  testId,
  label,
  title,
  shortcut,
  active,
  onClick,
  children,
}: {
  testId: string;
  label: string;
  title: string;
  shortcut?: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const { open: tooltipOpen, tooltipNode, triggerProps } = useHoverTooltip({
    text: title,
    shortcut,
    placement: "left",
  });

  return (
    <>
      <button
        type="button"
        data-testid={testId}
        aria-label={label}
        aria-pressed={active}
        title={tooltipOpen ? undefined : title}
        onClick={onClick}
        onMouseEnter={triggerProps.onMouseEnter}
        onMouseLeave={triggerProps.onMouseLeave}
        onFocus={triggerProps.onFocus}
        onBlur={triggerProps.onBlur}
        onPointerDown={triggerProps.onPointerDown}
        className={cn(
          // The box stays transparent and square; the state layer is a ::before
          // inset by 3px with an 8px radius, so a hovered rail button reads as a
          // 38×38 rounded square inside the 44×44 hit area.
          "relative flex h-11 w-11 shrink-0 items-center justify-center text-ink transition-colors",
          "before:pointer-events-none before:absolute before:inset-[3px] before:z-0 before:rounded-[8px] before:content-[''] before:transition-colors",
          "hover:before:bg-toolbar-hover focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand/70",
          active ? "text-ink before:bg-toolbar-opened" : "",
        )}
      >
        {children}
      </button>
      {tooltipNode}
    </>
  );
}
