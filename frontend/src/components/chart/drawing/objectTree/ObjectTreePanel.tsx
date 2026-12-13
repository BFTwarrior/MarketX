"use client";

import { useMemo, useState } from "react";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { backendSessionAtom } from "@/store/authStore";
import { activeChartSlotAtom, candleVisibilityAtom, chartLayoutPresetAtom, chartPanesAtom, visibleChartSlots } from "@/store/replayLayoutStore";
import { drawingCommandManager } from "../history/CommandManager";
import { canTransferDrawings, createChartDrawingTransfer, type TransferMode } from "./chartDrawingTransfer";
import { useI18n } from "@/hooks/useI18n";
import { useHoverTooltip } from "@/components/ui/Tooltip";
import { timeframeShortLabel } from "@/components/toolbar/timeframeSelectorModel";
import { getMarketSymbol } from "@/services/market-data/symbols";
import {
  drawingsAtom,
  selectedDrawingIdsAtom,
  setSelectedDrawingIdsAtom,
  updateDrawingAtom,
  duplicateDrawingAtom,
  drawingLayoutIdAtom,
  drawingChartIdAtom,
  symbolAtom,
  timeframeAtom,
} from "@/store/chartStore";
import type { Drawing } from "@/types";
import { cn } from "@/utils/cn";
import { DataWindowPanel } from "./DataWindowPanel";
import { DrawingObjectRows } from "./DrawingObjectRows";
import { ObjectTreeToolbar } from "./ObjectTreeToolbar";
import { buildDrawingObjectTree, reorderDrawingObjectTree } from "./drawingObjectTree";
import { canGroupDrawingsBySyncMode } from "../persistence/drawingSyncScope";
import {
  formatObjectTreeChartTitle,
  formatObjectTreeTimeframeLabel,
} from "./dataWindowModel";
import type { RenameTarget } from "./objectTreeTypes";
import { useObjectTreeCommands } from "./useObjectTreeCommands";
import { useDrawingBulkActions } from "../bulk/useDrawingBulkActions";
import { reportFrontendError } from "@/services/feedback/errorReporter";
import { drawingClipboard } from "../history/ClipboardManager";

type ObjectTreeTab = "tree" | "dataWindow";

export function ObjectTreePanel() {
  const { t, language, drawingToolName } = useI18n();
  const store = useStore();
  const drawings = useAtomValue(drawingsAtom);
  const panes = useAtomValue(chartPanesAtom);
  const preset = useAtomValue(chartLayoutPresetAtom);
  const activeChartSlot = useAtomValue(activeChartSlotAtom);
  const candleVisibility = useAtomValue(candleVisibilityAtom);
  const setCandleVisibility = useSetAtom(candleVisibilityAtom);
  const backendSession = useAtomValue(backendSessionAtom);
  const selected = useAtomValue(selectedDrawingIdsAtom);
  const setSelected = useSetAtom(setSelectedDrawingIdsAtom);
  const updateDrawing = useSetAtom(updateDrawingAtom);
  const duplicateDrawing = useSetAtom(duplicateDrawingAtom);
  const layoutId = useAtomValue(drawingLayoutIdAtom);
  const chartId = useAtomValue(drawingChartIdAtom);
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const bulk = useDrawingBulkActions();
  const [activeTab, setActiveTab] = useState<ObjectTreeTab>("tree");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [rename, setRename] = useState<RenameTarget | null>(null);
  const tree = useMemo(() => buildDrawingObjectTree(drawings), [drawings]);
  const marketMeta = symbol ? getMarketSymbol(symbol) : undefined;
  const timeframeLabel = formatObjectTreeTimeframeLabel(
    timeframeShortLabel(timeframe, language),
    timeframe,
    language,
  );
  const chartTitle = formatObjectTreeChartTitle(symbol || "—", timeframeLabel, marketMeta?.exchange);
  const commands = useObjectTreeCommands({
    drawings,
    selected,
    updateDrawing,
    symbol,
    layoutId,
    chartId,
    translate: t,
  });
  const selectedDrawings = drawings.filter((drawing) => selected.has(drawing.id));
  const canUngroup = selectedDrawings.some((drawing) => Boolean(drawing.group));
  const canTransfer = !backendSession && canTransferDrawings(selectedDrawings, symbol, layoutId, chartId);
  const visibleSlots = visibleChartSlots(preset);
  const targets = panes.filter((pane) => pane.id !== chartId && visibleSlots.includes(pane.slot)).map((pane) => ({
    id: pane.id,
    label: t("chartTasks.defaultName", { index: pane.slot + 1 }),
    disabled: !canTransfer || !pane.initialized || pane.symbol !== symbol,
  }));
  const candlesVisible = candleVisibility[activeChartSlot] !== false;

  const toggleCollapsed = (id: string) => {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCollapsed(next);
  };
  const commitRename = () => commands.commitRename(rename, setRename);
  const cloneSelected = () => {
    const drawingId = selectedDrawings[0]?.id;
    if (drawingId) duplicateDrawing(drawingId);
  };
  const transferSelected = (mode: TransferMode, targetId: string) => {
    try {
      drawingCommandManager.execute(createChartDrawingTransfer(store, selectedDrawings, targetId, mode));
    } catch (error) {
      console.error("Drawing transfer failed", error);
    }
  };
  const copySelected = () => {
    if (!selectedDrawings.length) return;
    void drawingClipboard.copy(selectedDrawings).catch(error => {
      reportFrontendError(error, { title: t("chartParity.copyFailed"), logPrefix: "Drawing copy" });
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-terminal-panel" data-object-tree>
      <ObjectTreeTabs activeTab={activeTab} onSelect={setActiveTab} />

      {activeTab === "dataWindow" ? (
        <DataWindowPanel />
      ) : (
        <>
          <ObjectTreeToolbar
            canGroup={canGroupDrawingsBySyncMode(selectedDrawings)}
            canUngroup={canUngroup}
            selectedCount={selectedDrawings.length}
            canCopy={typeof navigator !== "undefined" && typeof navigator.clipboard?.writeText === "function"}
            drawingCount={drawings.length}
            onGroup={commands.groupSelected}
            onClone={cloneSelected}
            onCopy={copySelected}
            targets={targets}
            onTransfer={transferSelected}
            onLock={bulk.toggleLock}
            onHide={bulk.toggleVisibility}
            onDelete={bulk.remove}
            onUngroup={commands.ungroupSelected}
          />
          <DrawingObjectRows
            key={JSON.stringify([layoutId, chartId, symbol])}
            tree={tree}
            selected={selected}
            setSelected={setSelected}
            collapsed={collapsed}
            toggleCollapsed={toggleCollapsed}
            rename={rename}
            setRename={setRename}
            drawingToolName={drawingToolName}
            onCommitRename={commitRename}
            onMoveNode={commands.moveNode}
            onMoveNodeTo={commands.moveNodeTo}
            canMoveNode={(id, direction) => reorderDrawingObjectTree(drawings, id, direction).size > 0}
            onSetSyncMode={commands.setSyncMode}
            onToggleLock={bulk.toggleLock}
            onToggleVisibility={bulk.toggleVisibility}
            onRemove={bulk.remove}
            candlesVisible={candlesVisible}
            onToggleCandles={() => setCandleVisibility((current) => ({
              ...current,
              [activeChartSlot]: !candlesVisible,
            }))}
            chartTitle={chartTitle}
            emptyLabel={t("objectTree.empty")}
          />
        </>
      )}
    </div>
  );
}


function ObjectTreeTabs({
  activeTab,
  onSelect,
}: {
  activeTab: ObjectTreeTab;
  onSelect: (tab: ObjectTreeTab) => void;
}) {
  const { t } = useI18n();
  const tooltip = useHoverTooltip({
    text: t("rightRail.objectsAndData"),
    placement: "bottom",
  });

  return (
    <div className="shrink-0 px-4 pt-3 pb-0.5" data-object-tree-tabs>
      <div
        role="tablist"
        aria-label={t("rightRail.objectsAndData")}
        className="flex h-[34px] items-center gap-[3px] rounded-lg bg-[#f2f2f2] p-[3px] dark:bg-terminal-panel-2"
        onMouseEnter={tooltip.triggerProps.onMouseEnter}
        onMouseLeave={tooltip.triggerProps.onMouseLeave}
        onFocus={tooltip.triggerProps.onFocus}
        onBlur={tooltip.triggerProps.onBlur}
        onPointerDown={tooltip.triggerProps.onPointerDown}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "tree"}
          data-object-tree-tab="tree"
          onClick={() => onSelect("tree")}
          className={cn(
            "h-7 min-w-0 flex-1 rounded-[5px] text-[14px] leading-[18px] font-medium transition-colors",
            activeTab === "tree" ? "bg-terminal-panel text-ink shadow-xs" : "text-ink-muted hover:text-ink",
          )}
        >
          {t("objectTree.tab.tree")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "dataWindow"}
          data-object-tree-tab="dataWindow"
          onClick={() => onSelect("dataWindow")}
          className={cn(
            "h-7 min-w-0 flex-1 rounded-[5px] text-[14px] leading-[18px] font-medium transition-colors",
            activeTab === "dataWindow" ? "bg-terminal-panel text-ink shadow-xs" : "text-ink-muted hover:text-ink",
          )}
        >
          {t("objectTree.tab.dataWindow")}
        </button>
      </div>
      {tooltip.tooltipNode}
    </div>
  );
}
