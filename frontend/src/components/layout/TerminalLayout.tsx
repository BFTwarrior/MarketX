"use client";
import { useAtomValue, useSetAtom } from "jotai";
import {
  alertCenterOpenAtom,
  panelsAtom,
  rightOpenAtom,
  rightPanelRestoreWidthAtom,
  rightPanelTabAtom,
  themeAtom,
  setAlertPanelWidthAtom,
  setPanelAtom,
} from "@/store/uiStore";
import {
  alertPanelWidthBounds,
  clampRightPanelWidth,
  resolveAlertPanelWidth,
  rightPanelWidthBounds,
} from "@/services/rightPanelWidth";
import { RIGHT_DIVIDER_WIDTH } from "@/store/workspaceDefaults";
import { useI18n } from "@/hooks/useI18n";
import { Resizer } from "@/components/ui/Resizer";
import { BottomWorkspaceDock } from "./BottomWorkspaceDock";

/**
 * Full-screen trading terminal frame:
 *
 *   ┌───────────────── Top Toolbar ─────────────────┐
 *   │ L │            Center Chart           │ Right │
 *   │ e │                                   │ Watch │
 *   │ f │                                   │ list  │
 *   │ t ├──────── Bottom Workspace Dock ────┴───────┤
 *   └───────────────────────────────────────────────┘
 *
 * All dock sizes are persisted in the UI store and resizable via dividers.
 *
 * The bottom dock owns its right-aligned controls and resize behavior.
 */
export function TerminalLayout({
  toolbar,
  leftRail,
  chart,
  rightPanel,
  rightRail,
  bottom,
}: {
  toolbar: React.ReactNode;
  leftRail: React.ReactNode;
  chart: React.ReactNode;
  rightPanel: React.ReactNode;
  rightRail: React.ReactNode;
  bottom: React.ReactNode;
}) {
  const { t } = useI18n();
  const panels = useAtomValue(panelsAtom);
  const rightOpen = useAtomValue(rightOpenAtom);
  const rightPanelTab = useAtomValue(rightPanelTabAtom);
  const theme = useAtomValue(themeAtom);
  const alertsOpen = useAtomValue(alertCenterOpenAtom);
  const setPanel = useSetAtom(setPanelAtom);
  const setAlertPanelWidth = useSetAtom(setAlertPanelWidthAtom);
  const rightBounds = rightPanelWidthBounds(rightPanelTab);
  const rightWidth = clampRightPanelWidth(panels.right, rightPanelTab);
  // The alerts column must not inherit the Pine editor width; `panels.right`
  // holds ~922px while that tab is active (see resolveAlertPanelWidth). The
  // remembered non-Pine width keeps a drag made during Pine visible at once.
  const rememberedSidebarWidth = useAtomValue(rightPanelRestoreWidthAtom);
  const alertBounds = alertPanelWidthBounds();
  const alertWidth = resolveAlertPanelWidth(
    panels.right,
    rightPanelTab,
    rememberedSidebarWidth,
  );

  return (
    <div className="desktop-terminal flex h-dvh w-screen flex-col overflow-clip bg-terminal-bg">
      {/* Top toolbar — measured TradingView height: 38px */}
      <div
        data-terminal-header
        className={`${theme === "light" ? "h-[38px]" : "h-10"} shrink-0 border-b border-terminal-border bg-terminal-panel dark:bg-terminal-bg`}
      >
        {toolbar}
      </div>

      {/* Body: left rail | center+bottom | right sidebar */}
      <div
        data-terminal-body
        className={`flex min-h-0 flex-1 gap-0 ${theme === "light" ? "pt-1" : "pt-0"}`}
        style={theme === "light" ? { backgroundColor: "#ebebeb" } : undefined}
      >
        {/* Left drawing rail (fixed width) */}
        {leftRail && <div
          className={`relative shrink-0 overflow-hidden bg-terminal-panel ${theme === "dark" ? "after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-terminal-border" : ""}`}
          style={{ width: panels.left }}
        >
          {leftRail}
        </div>}

        {/* Center column = chart (+ bottom dock) */}
        <div
          data-terminal-chart
          className={`relative ${theme === "light" ? "ml-1" : "ml-0"} flex min-w-0 flex-1 flex-col overflow-hidden bg-(--chart-bg)`}
        >
          <div className="min-h-0 flex-1 bg-(--chart-bg)">{chart}</div>

          <BottomWorkspaceDock>{bottom}</BottomWorkspaceDock>
        </div>

        {/*
         * Right dock — the divider is ALWAYS present (RIGHT_DIVIDER_WIDTH) and
         * both dock states use `panels.right`, so switching between the
         * watchlist and the alerts panel cannot move the chart by a pixel, even
         * if the user has resized the sidebar. TradingView gets the same effect
         * from its single `.widgetbar-pages` column (302px, measured over CDP).
         *
         * The alerts panel is a layout column, NOT an overlay: opening it takes
         * `.layout__area--center` 1815 -> 1514 and the chart canvas
         * 1749 -> 1448. `AlertCenter` portals its docked body into this node.
         *
         * The alerts divider is a real `Resizer` (220–460px sidebar bounds), so
         * the column can be dragged narrower — TradingView's alerts page is also
         * resizable. Its width resolves independently of the Pine editor column;
         * see `resolveAlertPanelWidth`.
         */}
        {alertsOpen ? (
          <>
            <Resizer
              axis="col"
              edge="right"
              min={alertBounds.min}
              max={alertBounds.max}
              value={alertWidth}
              onChange={(v) => setAlertPanelWidth(v)}
            />
            {/* Layout slot only — the docked panel inside carries its own
                role="dialog" + aria-label, so this must not add a second
                landmark that would be announced around it. */}
            <div
              data-alert-panel-host
              className="shrink-0 overflow-hidden border-l border-terminal-border bg-terminal-panel"
              style={{ width: alertWidth }}
            />
          </>
        ) : rightOpen ? (
          <>
            <Resizer
              axis="col"
              edge="right"
              min={rightBounds.min}
              max={rightBounds.max}
              value={rightWidth}
              onChange={(v) => setPanel("right", v)}
            />
            <aside
              aria-label={t("layout.marketSidebar")}
              className="shrink-0 overflow-hidden border-l border-terminal-border bg-terminal-panel"
              style={{ width: rightWidth }}
            >
              {rightPanel}
            </aside>
          </>
        ) : (
          // Reserve the divider even with the dock closed, so opening the dock
          // narrows the chart by exactly the panel width (302), not 305.
          <div
            aria-hidden
            className="shrink-0"
            style={theme === "light"
              ? { width: RIGHT_DIVIDER_WIDTH, backgroundColor: "#ebebeb" }
              : { width: RIGHT_DIVIDER_WIDTH }}
          />
        )}
        {rightRail}
      </div>
    </div>
  );
}
