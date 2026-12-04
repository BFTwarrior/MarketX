"use client";

import { useMemo, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  ChevronDown,
  Eye,
  EyeOff,
  Folder,
  FolderMinus,
  Lock,
  LockOpen,
  MoveDown,
  MoveUp,
  Pencil,
  Globe2,
  Trash2,
} from "lucide-react";
import type { Drawing, DrawingSyncMode } from "@/types";
import {
  drawingsAtom,
  selectedDrawingIdsAtom,
  setSelectedDrawingIdsAtom,
  updateDrawingAtom,
  drawingLayoutIdAtom,
  drawingChartIdAtom,
  symbolAtom,
  timeframeAtom,
} from "@/store/chartStore";
import { useI18n } from "@/hooks/useI18n";
import { useHoverTooltip } from "@/components/ui/Tooltip";
import { timeframeShortLabel } from "@/components/toolbar/timeframeSelectorModel";
import { formatWatchlistTicker } from "@/components/watchlist/watchlistModel";
import { DataWindowPanel } from "./DataWindowPanel";
import { cn } from "@/utils/cn";
import {
  BatchPropertyChangeCommand,
  PropertyChangeCommand,
  drawingCommandManager,
} from "../history/CommandManager";
import {
  buildDrawingObjectTree,
  createDrawingGroup,
  drawingObjectLabel,
  normalizeDrawingObjectName,
  reorderDrawingObjectTree,
} from "./drawingObjectTree";
import {
  DRAWING_SYNC_MODE_OPTIONS,
  canGroupDrawingsBySyncMode,
  drawingSyncBinding,
  drawingSyncMode,
} from "../persistence/drawingSyncScope";
import { useDrawingBulkActions } from "../bulk/useDrawingBulkActions";
import type { DrawingBulkScope } from "../bulk/drawingBulkOperations";

type RenameTarget = { kind: "drawing" | "group"; id: string; value: string };
type ObjectTreeTab = "tree" | "dataWindow";

export function ObjectTreePanel() {
  const { t, language, drawingToolName, drawingSyncModeText } = useI18n();
  const drawings = useAtomValue(drawingsAtom);
  const selected = useAtomValue(selectedDrawingIdsAtom);
  const setSelected = useSetAtom(setSelectedDrawingIdsAtom);
  const updateDrawing = useSetAtom(updateDrawingAtom);
  const layoutId = useAtomValue(drawingLayoutIdAtom);
  const chartId = useAtomValue(drawingChartIdAtom);
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const bulk = useDrawingBulkActions();
  const [activeTab, setActiveTab] = useState<ObjectTreeTab>("tree");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [rename, setRename] = useState<RenameTarget | null>(null);
  const [syncMenu, setSyncMenu] = useState<string | null>(null);
  const tree = useMemo(() => buildDrawingObjectTree(drawings), [drawings]);
  const chartRowTitle = `${formatWatchlistTicker(symbol || "—")}, ${timeframeShortLabel(timeframe, language)}`;

  const executeBatch = (
    targets: readonly Drawing[],
    patch: (drawing: Drawing) => Partial<Drawing>,
    oldPatch: (drawing: Drawing) => Partial<Drawing>,
    label: string,
  ) => {
    if (targets.length === 0) return;
    drawingCommandManager.execute(
      new BatchPropertyChangeCommand(
        updateDrawing,
        targets.map((drawing) => ({
          id: drawing.id,
          newProps: patch(drawing),
          oldProps: oldPatch(drawing),
        })),
        label,
      ),
    );
  };

  const commitRename = () => {
    if (!rename) return;
    const value = normalizeDrawingObjectName(rename.value);
    if (rename.kind === "drawing") {
      const drawing = drawings.find((item) => item.id === rename.id);
      if (drawing && value !== drawing.name) {
        drawingCommandManager.execute(
          new PropertyChangeCommand(
            updateDrawing,
            drawing.id,
            { name: value },
            { name: drawing.name },
          ),
        );
      }
    } else if (value) {
      const members = drawings.filter((item) => item.group?.id === rename.id);
      executeBatch(
        members,
        (drawing) => ({ group: { id: rename.id, name: value } }),
        (drawing) => ({ group: drawing.group }),
        "Rename Group",
      );
    }
    setRename(null);
  };

  const groupSelected = () => {
    const members = drawings.filter((drawing) => selected.has(drawing.id));
    if (!canGroupDrawingsBySyncMode(members)) return;
    const group = createDrawingGroup(drawings, t("objectTree.defaultGroupName"));
    executeBatch(members, () => ({ group }), (drawing) => ({ group: drawing.group }), "Group Objects");
  };

  const setSyncMode = (members: readonly Drawing[], mode: DrawingSyncMode) => {
    const groupId = members[0]?.group?.id;
    const targets = groupId
      ? drawings.filter((drawing) => drawing.group?.id === groupId)
      : members;
    const context = { symbol, layoutId, chartId };
    executeBatch(
      targets,
      () => ({ sync: drawingSyncBinding(mode, context) }),
      (drawing) => ({ sync: drawing.sync }),
      "Change Drawing Sync",
    );
    setSyncMenu(null);
  };

  const ungroupSelected = () => {
    const members = drawings.filter((drawing) => selected.has(drawing.id) && drawing.group);
    executeBatch(members, () => ({ group: undefined }), (drawing) => ({ group: drawing.group }), "Ungroup Objects");
  };

  const moveNode = (nodeId: string, direction: "up" | "down") => {
    const zIndices = reorderDrawingObjectTree(drawings, nodeId, direction);
    const targets = drawings.filter((drawing) => zIndices.has(drawing.id));
    executeBatch(
      targets,
      (drawing) => ({ zIndex: zIndices.get(drawing.id) }),
      (drawing) => ({ zIndex: drawing.zIndex }),
      direction === "up" ? "Move Object Up" : "Move Object Down",
    );
  };

  const renameInput = (target: RenameTarget) => (
    <input
      autoFocus
      value={rename?.value ?? target.value}
      onChange={(event) => setRename({ ...target, value: event.target.value })}
      onBlur={commitRename}
      onKeyDown={(event) => {
        if (event.key === "Enter") commitRename();
        if (event.key === "Escape") setRename(null);
      }}
      onClick={(event) => event.stopPropagation()}
      aria-label={target.kind === "group" ? t("objectTree.renameGroup") : t("objectTree.renameDrawing")}
      className="min-w-0 flex-1 rounded-sm border border-brand bg-terminal-bg px-1 py-0.5 text-xs text-ink outline-hidden"
    />
  );

  const rowActions = (
    members: readonly Drawing[],
    nodeId: string,
    startRename: () => void,
    isActiveRow: boolean,
  ) => {
    const visible = members.some((drawing) => drawing.visible !== false);
    const locked = members.length > 0 && members.every((drawing) => drawing.locked);
    const mode = drawingSyncMode(members[0]);
    const activeSyncOption = DRAWING_SYNC_MODE_OPTIONS.find((option) => option.id === mode);
    const localizedModeLabel = activeSyncOption
      ? drawingSyncModeText(activeSyncOption.id, {
          label: activeSyncOption.label,
          description: activeSyncOption.description,
        }).label
      : mode;
    const scope: DrawingBulkScope =
      members.length > 1 && members[0]?.group
        ? { kind: "group", groupId: members[0].group.id }
        : { kind: "object", drawingId: members[0].id };
    return (
      <div
        className={cn(
          "ml-auto flex shrink-0 items-center transition-opacity",
          isActiveRow
            ? "opacity-100"
            : "opacity-0 group-hover:opacity-100 focus-within:opacity-100",
        )}
      >
        <TreeButton label={t("objectTree.rename")} onClick={startRename}><Pencil size={12} /></TreeButton>
        <TreeButton label={visible ? t("objectTree.hide") : t("objectTree.show")} onClick={() => bulk.toggleVisibility(scope)}>{visible ? <Eye size={13} /> : <EyeOff size={13} />}</TreeButton>
        <TreeButton label={locked ? t("objectTree.unlock") : t("objectTree.lock")} onClick={() => bulk.toggleLock(scope)}>{locked ? <Lock size={12} /> : <LockOpen size={12} />}</TreeButton>
        <div className="relative">
          <TreeButton label={t("objectTree.syncPrefix", { mode: localizedModeLabel })} onClick={() => setSyncMenu(syncMenu === nodeId ? null : nodeId)}><Globe2 size={12} /></TreeButton>
          {syncMenu === nodeId && (
            <div className="popover-panel absolute right-0 top-full z-50 w-40 rounded-sm border border-terminal-border bg-terminal-panel-2 p-1 shadow-xl">
              {DRAWING_SYNC_MODE_OPTIONS.map((option) => {
                const optionLabel = drawingSyncModeText(option.id, {
                  label: option.label,
                  description: option.description,
                }).label;
                return (
                  <button key={option.id} type="button" aria-label={`${optionLabel} ${nodeId}`} onClick={(event) => { event.stopPropagation(); setSyncMode(members, option.id); }} className={cn("w-full rounded-sm px-2 py-1.5 text-left text-xs hover:bg-terminal-hover", mode === option.id ? "text-brand" : "text-ink")}>{optionLabel}</button>
                );
              })}
            </div>
          )}
        </div>
        <TreeButton label={t("objectTree.moveUp")} onClick={() => moveNode(nodeId, "up")}><MoveUp size={12} /></TreeButton>
        <TreeButton label={t("objectTree.moveDown")} onClick={() => moveNode(nodeId, "down")}><MoveDown size={12} /></TreeButton>
        <TreeButton label={members.length > 1 ? t("objectTree.deleteGroup") : t("objectTree.delete")} onClick={() => bulk.remove(scope)}><Trash2 size={12} /></TreeButton>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-terminal-panel" data-object-tree>
      {/* TradingView-aligned segmented tabs for Object Tree and Data Window */}
      <div className="shrink-0 px-4 pt-3 pb-2" data-object-tree-tabs>
        <div
          role="tablist"
          aria-label={t("rightRail.objectsAndData")}
          className="flex h-[34px] rounded-lg border border-terminal-border bg-terminal-panel-2 p-[3px]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "tree"}
            data-object-tree-tab="tree"
            onClick={() => setActiveTab("tree")}
            className={cn(
              "flex-1 rounded-md text-[13px] font-medium transition-colors",
              activeTab === "tree"
                ? "bg-terminal-panel text-ink shadow-xs"
                : "text-ink-muted hover:text-ink",
            )}
          >
            {t("objectTree.tab.tree")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "dataWindow"}
            data-object-tree-tab="dataWindow"
            onClick={() => setActiveTab("dataWindow")}
            className={cn(
              "flex-1 rounded-md text-[13px] font-medium transition-colors",
              activeTab === "dataWindow"
                ? "bg-terminal-panel text-ink shadow-xs"
                : "text-ink-muted hover:text-ink",
            )}
          >
            {t("objectTree.tab.dataWindow")}
          </button>
        </div>
      </div>

      {activeTab === "dataWindow" ? (
        <DataWindowPanel />
      ) : (
        <>
          <div className="flex h-9 shrink-0 items-center justify-end gap-0.5 border-b border-terminal-border px-2">
            <TreeButton label={t("objectTree.lockSelected")} disabled={selected.size === 0} onClick={() => bulk.toggleLock({ kind: "selected" })}><Lock size={14} /></TreeButton>
            <TreeButton label={t("objectTree.hideSelected")} disabled={selected.size === 0} onClick={() => bulk.toggleVisibility({ kind: "selected" })}><EyeOff size={14} /></TreeButton>
            <TreeButton label={t("objectTree.deleteSelected")} disabled={selected.size === 0} onClick={() => bulk.remove({ kind: "selected" })}><Trash2 size={14} /></TreeButton>
            <TreeButton label={t("objectTree.groupSelected")} disabled={!canGroupDrawingsBySyncMode(drawings.filter((drawing) => selected.has(drawing.id)))} onClick={groupSelected}><TvFolderPlusIcon /></TreeButton>
            <TreeButton label={t("objectTree.ungroupSelected")} disabled={!drawings.some((drawing) => selected.has(drawing.id) && drawing.group)} onClick={ungroupSelected}><FolderMinus size={15} /></TreeButton>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto py-1">
            {/* Active chart root node mirroring TradingView Object Tree */}
            <div className="flex h-9 items-center gap-2 px-3 text-[13px] font-medium text-ink">
              <TvCandlesIcon />
              <span className="min-w-0 flex-1 truncate">{chartRowTitle}</span>
            </div>
            {tree.length === 0 && (
              <div className="px-4 py-6 text-center text-xs text-ink-faint">
                {t("objectTree.empty")}
              </div>
            )}
            {tree.map((node) => {
              if (node.kind === "drawing") {
                const active = selected.has(node.drawing.id);
                const label = drawingObjectLabel(node.drawing, drawingToolName);
                return (
                  <div
                    key={node.drawing.id}
                    className={cn(
                      "group flex h-8 cursor-pointer items-center gap-2 px-3 text-[13px] hover:bg-terminal-hover",
                      active && "bg-[#f0f3fa] dark:bg-[#2a2e39]",
                    )}
                    onClick={(event) => setSelected(event.ctrlKey || event.metaKey ? toggleId(selected, node.drawing.id) : [node.drawing.id])}
                    data-object-id={node.drawing.id}
                  >
                    <TvDrawingLineIcon />
                    {rename?.kind === "drawing" && rename.id === node.drawing.id ? renameInput(rename) : <span className="min-w-0 flex-1 truncate text-ink">{label}</span>}
                    {rowActions([node.drawing], node.drawing.id, () => setRename({ kind: "drawing", id: node.drawing.id, value: node.drawing.name ?? "" }), active)}
                  </div>
                );
              }
              const isCollapsed = collapsed.has(node.id);
              const groupSelectedState = node.drawings.every((drawing) => selected.has(drawing.id));
              return (
                <div key={node.id} data-object-group={node.id}>
                  <div
                    className={cn(
                      "group flex h-8 cursor-pointer items-center gap-1.5 px-3 text-[13px] hover:bg-terminal-hover",
                      groupSelectedState && "bg-[#f0f3fa] dark:bg-[#2a2e39]",
                    )}
                    onClick={() => setSelected(node.drawings.map((drawing) => drawing.id))}
                  >
                    <button
                      type="button"
                      aria-label={isCollapsed ? t("objectTree.expandGroup") : t("objectTree.collapseGroup")}
                      title={isCollapsed ? t("objectTree.expandGroup") : t("objectTree.collapseGroup")}
                      onClick={(event) => { event.stopPropagation(); setCollapsed(toggleId(collapsed, node.id)); }}
                      className="text-ink-muted"
                    >
                      <ChevronDown size={14} className={cn("tv-chevron-spring", isCollapsed && "-rotate-90")} />
                    </button>
                    <Folder size={14} className="shrink-0 text-ink-muted" />
                    {rename?.kind === "group" && rename.id === node.id ? renameInput(rename) : <span className="min-w-0 flex-1 truncate font-medium text-ink">{node.name}</span>}
                    {rowActions(node.drawings, node.id, () => setRename({ kind: "group", id: node.id, value: node.name }), groupSelectedState)}
                  </div>
                  {!isCollapsed && node.drawings.map((drawing) => {
                    const memberActive = selected.has(drawing.id);
                    const memberLabel = drawingObjectLabel(drawing, drawingToolName);
                    return (
                      <div
                        key={drawing.id}
                        className={cn(
                          "group ml-5 flex h-8 cursor-pointer items-center gap-2 border-l border-terminal-border px-2.5 text-[13px] hover:bg-terminal-hover",
                          memberActive && "bg-[#f0f3fa] dark:bg-[#2a2e39]",
                        )}
                        onClick={(event) => { event.stopPropagation(); setSelected(event.ctrlKey || event.metaKey ? toggleId(selected, drawing.id) : [drawing.id]); }}
                        data-object-id={drawing.id}
                      >
                        <TvDrawingLineIcon />
                        {rename?.kind === "drawing" && rename.id === drawing.id ? renameInput(rename) : <span className="min-w-0 flex-1 truncate text-ink">{memberLabel}</span>}
                        {rowActions([drawing], drawing.id, () => setRename({ kind: "drawing", id: drawing.id, value: drawing.name ?? "" }), memberActive)}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function TvFolderPlusIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5.5 6C4.67 6 4 6.67 4 7.5V20.5c0 .83.67 1.5 1.5 1.5H16v-1H5.5a.5.5 0 0 1-.5-.5V12h16v1h1V9.5c0-.83-.67-1.5-1.5-1.5h-8.8L9.86 6.15 9.71 6H5.5zM21 11H5V7.5c0-.28.22-.5.5-.5h3.8l1.85 1.85.14.15h9.21c.28 0 .5.22.5.5V11zm1 11v-3h3v-1h-3v-3h-1v3h-3v1h3v3h1z"
      />
    </svg>
  );
}

function TvCandlesIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 28 28" fill="currentColor" className="shrink-0 text-ink-muted" aria-hidden="true">
      <path d="M17 11v6h3v-6h-3zm-.5-1h4a.5.5 0 0 1 .5.5v7a.5.5 0 0 1-.5.5h-4a.5.5 0 0 1-.5-.5v-7a.5.5 0 0 1 .5-.5z" />
      <path d="M18 7h1v3.5h-1zm0 10.5h1V21h-1z" />
      <path d="M9 8v12h3V8H9zm-.5-1h4a.5.5 0 0 1 .5.5v13a.5.5 0 0 1-.5.5h-4a.5.5 0 0 1-.5-.5v-13a.5.5 0 0 1 .5-.5z" />
      <path d="M10 4h1v3.5h-1zm0 16.5h1V24h-1z" />
    </svg>
  );
}

function TvDrawingLineIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 28 28" fill="currentColor" className="shrink-0 text-ink-muted" aria-hidden="true">
      <path d="M21.85 7.25a2.25 2.25 0 1 0-3.18 3.18l-8.24 8.24a2.25 2.25 0 1 0 1.06 1.06l8.24-8.24a2.25 2.25 0 0 0 2.12-4.24ZM20.79 9.73a1.25 1.25 0 1 1 0-1.76 1.25 1.25 0 0 1 0 1.76ZM7.21 20.79a1.25 1.25 0 1 1 1.76 0 1.25 1.25 0 0 1-1.76 0Z" />
    </svg>
  );
}

function toggleId(values: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(values);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

function TreeButton({
  label,
  children,
  onClick,
  ...props
}: {
  label: string;
  children: React.ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { open: tooltipOpen, tooltipNode, triggerProps } = useHoverTooltip({
    text: label,
    placement: "bottom",
    disabled: Boolean(props.disabled),
  });

  return (
    <>
      <button
        type="button"
        title={tooltipOpen ? undefined : label}
        aria-label={label}
        onClick={(event) => {
          event.stopPropagation();
          onClick?.(event);
        }}
        onMouseEnter={triggerProps.onMouseEnter}
        onMouseLeave={triggerProps.onMouseLeave}
        onFocus={triggerProps.onFocus}
        onBlur={triggerProps.onBlur}
        onPointerDown={triggerProps.onPointerDown}
        className="flex h-7 w-7 items-center justify-center rounded-sm text-ink-muted hover:bg-terminal-hover hover:text-ink disabled:cursor-default disabled:opacity-30"
        {...props}
      >
        {children}
      </button>
      {tooltipNode}
    </>
  );
}
