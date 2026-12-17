"use client";

import { useState } from "react";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { backendSessionAtom } from "@/store/authStore";
import { activeChartSlotAtom, candleVisibilityAtom, chartLayoutPresetAtom, chartPanesAtom, visibleChartSlots } from "@/store/replayLayoutStore";
import { drawingCommandManager } from "../history/CommandManager";
import { useDrawingHistoryScope } from "../history/useCommandHistory";
import { canTransferDrawings, createChartDrawingTransfer, type TransferMode } from "./chartDrawingTransfer";
import { useI18n } from "@/hooks/useI18n";
import { useHoverTooltip } from "@/components/ui/Tooltip";
import { timeframeShortLabel } from "@/components/toolbar/timeframeSelectorModel";
import { useMarketSymbol } from "@/store/marketSymbolStore";
import {
  drawingsAtom,
  selectedDrawingIdsAtom,
  setSelectedDrawingIdsAtom,
  updateDrawingAtom,
  addDrawingAtom, removeDrawingAtom,
  drawingLayoutIdAtom,
  drawingChartIdAtom,
  symbolAtom,
  timeframeAtom,
} from "@/store/chartStore";
import type { Drawing } from "@/types";
import { cn } from "@/utils/cn";
import { DataWindowPanel } from "./DataWindowPanel";
import { DrawingObjectRows } from "./DrawingObjectRows";
import { GroupSettings } from "./GroupSettings";
import { ObjectTreeToolbar } from "./ObjectTreeToolbar";
import { useTreeLayers } from "./useTreeLayers";
import {
  formatObjectTreeChartTitle,
  formatObjectTreeTimeframeLabel,
} from "./dataWindowModel";
import type { RenameTarget } from "./objectTreeTypes";
import { useObjectTreeCommands } from "./useObjectTreeCommands";
import { useDrawingBulkActions } from "../bulk/useDrawingBulkActions";
import { reportFrontendError } from "@/services/feedback/errorReporter";
import { drawingClipboard, preparePastedDrawings } from "../history/ClipboardManager";

type ObjectTreeTab = "tree" | "dataWindow";

function useTreeState() {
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
  const add = useSetAtom(addDrawingAtom);
  const remove = useSetAtom(removeDrawingAtom);
  const layoutId = useAtomValue(drawingLayoutIdAtom);
  const chartId = useAtomValue(drawingChartIdAtom);
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const bulk = useDrawingBulkActions();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [rename, setRename] = useState<RenameTarget | null>(null);
  const layers = useTreeLayers(drawings, selected, JSON.stringify([layoutId, chartId, symbol]));
  const tree = layers.tree;
  const marketMeta = useMarketSymbol(symbol);
  const timeframeLabel = formatObjectTreeTimeframeLabel(
    timeframeShortLabel(timeframe, language),
    timeframe,
    language,
  );
  const chartTitle = formatObjectTreeChartTitle(symbol || "—", timeframeLabel, marketMeta?.exchange);
  const commands = useObjectTreeCommands({
    drawings,
    updateDrawing,
    symbol,
    layoutId,
    chartId,
    renameFolder: layers.rename,
  });
  const selectedDrawings = drawings.filter((drawing) => selected.has(drawing.id));
  const canUngroup = !!layers.active || selectedDrawings.some((drawing) => Boolean(drawing.group));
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
  const insert = (items: Drawing[]) => {
    const copies = preparePastedDrawings(items, { symbol, layoutId, chartId });
    if (!copies.length) return;
    const top = Math.max(0, ...drawings.map(d => d.zIndex ?? 0));
    copies.sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0)).forEach((d, i) => { d.zIndex = top + i + 1; });
    drawingCommandManager.execute({
      label: "Insert Drawings",
      execute() { copies.forEach(d => add(d)); setSelected(copies.map(d => d.id)); },
      undo() { copies.forEach(d => remove(d.id)); setSelected(selected); },
    });
  };
  const cloneSelected = () => insert(selectedDrawings);
  const paste = async () => {
    try {
      const items = await drawingClipboard.readOriginals();
      if (store.get(symbolAtom) === symbol && store.get(drawingChartIdAtom) === chartId &&
          store.get(drawingLayoutIdAtom) === layoutId) insert(items);
    } catch (error) {
      reportFrontendError(error, { title: t("chartParity.pasteFailed"), logPrefix: "Drawing paste" });
    }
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

  const groupIds = layers.groups.map(node => node.id);
  const groupsCollapsed = groupIds.length > 0 && groupIds.every(id => collapsed.has(id));
  const toggleGroups = groupIds.length ? () => setCollapsed(new Set(groupsCollapsed ? [] : groupIds)) : undefined;
  return {
    layers, tree, drawings, selectedDrawings, canUngroup, commands, cloneSelected, copySelected, paste, targets,
    transferSelected, bulk, layoutId, chartId, symbol, selected, setSelected, collapsed, toggleCollapsed,
    rename, setRename, drawingToolName, commitRename, candlesVisible, setCandleVisibility,
    activeChartSlot, chartTitle, description: marketMeta?.name, groupsCollapsed, toggleGroups,
  };
}

export function ObjectTreePanel() {
  useDrawingHistoryScope();
  const [activeTab, setActiveTab] = useState<ObjectTreeTab>("tree");
  const {
    layers, tree, selectedDrawings, canUngroup, commands, cloneSelected, copySelected, paste, targets,
    transferSelected, bulk, layoutId, chartId, symbol, selected, setSelected, collapsed, toggleCollapsed,
    rename, setRename, drawingToolName, commitRename, candlesVisible, setCandleVisibility,
    activeChartSlot, chartTitle, description, groupsCollapsed, toggleGroups,
  } = useTreeState();
  return (
    <div className="flex h-full min-h-0 flex-col bg-terminal-panel" data-object-tree>
      <ObjectTreeTabs activeTab={activeTab} onSelect={setActiveTab} />

      {activeTab === "dataWindow" ? (
        <DataWindowPanel />
      ) : (
        <>
          {layers.settings && <GroupSettings key={layers.settings.id} group={layers.settings}
            apply={patch => layers.apply(layers.settings!.drawings, patch)}
            close={() => layers.setSettings(undefined)}
            rename={() => {
              setRename({ kind: "group", id: layers.settings!.id, value: layers.settings!.name });
              layers.setSettings(undefined);
            }} />}
          <ObjectTreeToolbar
            groupsCollapsed={groupsCollapsed}
            onToggleGroups={toggleGroups}
            canGroup={layers.canGroup}
            selectedCount={selectedDrawings.length}
            onGroup={() => layers.groupSelected()}
            onClone={cloneSelected}
          />
          <DrawingObjectRows
            actions={{ copySelected, paste, targets, transferSelected, canUngroup }}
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
            layers={layers}
            onMoveNode={layers.step}
            onMoveNodeTo={layers.move}
            canMoveNode={layers.canMove}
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
            chartLabel={<ChartLabel title={chartTitle} description={description} />}
          />
        </>
      )}
    </div>
  );
}


function ChartLabel({ title, description }: { title: string; description?: string }) {
  const tooltip = useHoverTooltip({ text: description ?? title, placement: "top" });
  return <span {...tooltip.triggerProps} onMouseEnter={event => {
    const label = event.currentTarget.parentElement;
    if (label && label.scrollWidth > label.clientWidth) tooltip.triggerProps.onMouseEnter(event);
  }}>{title}{tooltip.tooltipNode}</span>;
}

function ObjectTreeTabs({
  activeTab,
  onSelect,
}: {
  activeTab: ObjectTreeTab;
  onSelect: (tab: ObjectTreeTab) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="shrink-0 px-4 pt-3 pb-0.5" data-object-tree-tabs>
      <div
        role="tablist"
        aria-label={t("rightRail.objectsAndData")}
        className="flex h-[34px] items-center gap-[3px] rounded-lg bg-[#f2f2f2] p-[3px] dark:bg-terminal-panel-2"
        onKeyDown={(event) => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          const first = event.key === "Home" || (event.key !== "End" && activeTab === "dataWindow");
          onSelect(first ? "tree" : "dataWindow");
          event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[first ? 0 : 1].focus();
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "tree"}
          tabIndex={activeTab === "tree" ? 0 : -1}
          data-object-tree-tab="tree"
          onClick={() => onSelect("tree")}
          className={cn(
            "h-7 min-w-0 flex-1 rounded-[5px] text-[14px] leading-[18px] font-medium transition-colors",
            activeTab === "tree" ? "bg-terminal-panel text-ink shadow-xs" : "text-ink hover:bg-terminal-panel/50",
          )}
        >
          {t("objectTree.tab.tree")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "dataWindow"}
          tabIndex={activeTab === "dataWindow" ? 0 : -1}
          data-object-tree-tab="dataWindow"
          onClick={() => onSelect("dataWindow")}
          className={cn(
            "h-7 min-w-0 flex-1 rounded-[5px] text-[14px] leading-[18px] font-medium transition-colors",
            activeTab === "dataWindow" ? "bg-terminal-panel text-ink shadow-xs" : "text-ink hover:bg-terminal-panel/50",
          )}
        >
          {t("objectTree.tab.dataWindow")}
        </button>
      </div>
    </div>
  );
}
