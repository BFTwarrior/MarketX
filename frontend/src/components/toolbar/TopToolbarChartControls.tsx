"use client";

import { useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { useAlertStore } from "@/store/alertStore";
import { setActivePaneTimeframeAtom } from "@/store/chartPaneCommands";
import { timeframeAtom } from "@/store/chartStore";
import { useComparisonSymbols } from "@/store/comparisonStore";
import { useReplayClientProjection } from "@/store/replayClientStore";
import {
  activeChartSlotAtom,
  chartPanesAtom,
} from "@/store/replayLayoutStore";
import {
  cancelReplaySelectionAtom,
  replaySelectionModeAtom,
  replayToolbarOpenAtom,
} from "@/store/replayUiState";
import {
  alertCenterOpenAtom,
  desktopWorkspaceAtom,
  toggleAlertCenterAtom,
} from "@/store/uiStore";
import { exitReplaySession } from "@/services/replay/replaySocket";
import { useI18n } from "@/hooks/useI18n";
import { cn } from "@/utils/cn";
import { ChartStyleMenu } from "./ChartStyleMenu";
import { ComparisonSearchDialog } from "./ComparisonSearchDialog";
import { DrawingHistoryControls } from "./DrawingHistoryControls";
import { IndicatorMenu } from "./IndicatorMenu";
import { QuickChartStyleSwitcher } from "./QuickChartStyleSwitcher";
import { ReplayModeMenu } from "./ReplayModeMenu";
import { SymbolSearch } from "./SymbolSearch";
import { TimeframeSelector } from "./TimeframeSelector";
import { ToolbarButton, ToolbarDivider } from "./ToolbarButton";
import { ToolbarReferenceIcon } from "./ToolbarReferenceIcon";

export function TopToolbarChartControls() {
  const { t, language } = useI18n();
  const actionLabelClass = language.startsWith("zh") ? "translate-y-px" : undefined;
  const desktopWorkspace = useAtomValue(desktopWorkspaceAtom);
  const globalTimeframe = useAtomValue(timeframeAtom);
  const chartPanes = useAtomValue(chartPanesAtom);
  const activeChartSlot = useAtomValue(activeChartSlotAtom);
  const activePane = chartPanes.find((pane) => pane.slot === activeChartSlot);
  const timeframe = activePane?.initialized ? activePane.timeframe : globalTimeframe;
  const setTimeframe = useSetAtom(setActivePaneTimeframeAtom);
  const replay = useReplayClientProjection();
  const replaySelection = useAtomValue(replaySelectionModeAtom);
  const replayToolbarOpen = useAtomValue(replayToolbarOpenAtom);
  const cancelReplaySelection = useSetAtom(cancelReplaySelectionAtom);
  const setReplayToolbarOpen = useSetAtom(replayToolbarOpenAtom);
  const toggleAlertCenter = useSetAtom(toggleAlertCenterAtom);
  const alertsOpen = useAtomValue(alertCenterOpenAtom);
  const alertCount = useAlertStore((state) => state.alerts.length);
  const comparisonSymbols = useComparisonSymbols();
  const [comparisonOpen, setComparisonOpen] = useState(false);

  const toggleReplay = () => {
    if (replaySelection !== "idle") {
      cancelReplaySelection();
      setReplayToolbarOpen(true);
    } else if (replay.snapshot) {
      void exitReplaySession();
      setReplayToolbarOpen(false);
    } else {
      setReplayToolbarOpen(!replayToolbarOpen);
    }
  };

  return (
    <>
      <div
        className={cn(
          "h-[38px] shrink-0 items-center",
          desktopWorkspace === "chart" ? "flex" : "hidden",
        )}
      >
        <SymbolSearch />
        <div className="h-[38px] w-1 shrink-0" aria-hidden="true" />
        <ToolbarButton
          size="icon"
          data-toolbar-control="compare"
          aria-label={t("toolbar.compare")}
          title={t("toolbar.compare")}
          aria-haspopup="dialog"
          aria-expanded={comparisonOpen}
          onClick={() => setComparisonOpen(true)}
        >
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" aria-hidden="true">
            <circle cx="13.5" cy="14.5" r="9.25" strokeWidth="0.85" />
            <path d="M9.5 14.5h8m-4-4v8" />
          </svg>
          {comparisonSymbols.length > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex size-3.5 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white">
              {comparisonSymbols.length}
            </span>
          )}
        </ToolbarButton>
        <ToolbarDivider />
        <TimeframeSelector timeframe={timeframe} onChange={setTimeframe} />
      </div>

      <div
        className={cn(
          "h-[38px] shrink-0 items-center",
          desktopWorkspace === "chart" ? "flex" : "hidden",
        )}
      >
        <ToolbarDivider />
        <QuickChartStyleSwitcher />
        <ChartStyleMenu />
        <ToolbarDivider />
        <IndicatorMenu />
        <ToolbarDivider />
        <ToolbarButton
          size="text"
          active={alertsOpen}
          data-toolbar-control="alerts"
          onClick={toggleAlertCenter}
          aria-pressed={alertsOpen}
          className="justify-start gap-1 pl-[5px] text-sm font-normal"
          title={t("toolbar.alerts")}
          shortcut="Alt + A"
          aria-label={t("toolbar.alerts")}
        >
          <ToolbarReferenceIcon name="alerts" size={28} />
          <span className={actionLabelClass}>{t("toolbar.alerts")}</span>
          {alertCount > 0 && (
            <span className="absolute right-0 top-0 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-choch px-0.5 text-xs font-bold text-black">
              {alertCount}
            </span>
          )}
        </ToolbarButton>
        <div className="flex items-center" data-toolbar-replay-controls>
          <ToolbarButton
            size="text"
            active={replay.snapshot != null || replaySelection !== "idle" || replayToolbarOpen}
            data-toolbar-control="replay"
            onClick={toggleReplay}
            title={t("toolbar.replay")}
            aria-label={t("toolbar.replay")}
            className="justify-start gap-1 pl-[5px] text-sm font-normal"
          >
            <svg aria-hidden="true" width="28" height="28" viewBox="0 0 28 28" fill="none">
              <path d="M13.5 20V9l-6 5.5 6 5.5zM21.5 20V9l-6 5.5 6 5.5z" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
            </svg>
            <span className={actionLabelClass}>{t("toolbar.replay")}</span>
          </ToolbarButton>
          <ReplayModeMenu />
        </div>
        <ToolbarDivider />
        <DrawingHistoryControls />
      </div>
      <ComparisonSearchDialog
        open={comparisonOpen}
        onClose={() => setComparisonOpen(false)}
      />
    </>
  );
}
