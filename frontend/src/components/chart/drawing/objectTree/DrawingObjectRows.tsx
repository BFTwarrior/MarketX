"use client";

import { useEffect, useRef, useState, type MouseEvent, type KeyboardEvent } from "react";
import { useSetAtom } from "jotai";
import { DrawingToolIcon } from "../DrawingToolIcon";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import { TreeContextMenu } from "./TreeContextMenu";
import type { DrawingMenuState } from "../../DrawingContextMenu";
import { setEditingDrawingAtom } from "@/store/chartStore";
import { useI18n } from "@/hooks/useI18n";
import { ChevronDown, Eye, EyeOff, Folder, Link2, Lock, LockOpen, Trash2 } from "lucide-react";
import type { Drawing, DrawingSyncMode, DrawingTool } from "@/types";
import { DrawingName } from "./DrawingName";
import type { TransferMode } from "./chartDrawingTransfer";
import type { useTreeLayers } from "./useTreeLayers";
import type { Drop, DrawingObjectTreeNode } from "./drawingObjectTree";
import type { DrawingBulkScope } from "../bulk/drawingBulkOperations";
import type { RenameTarget } from "./objectTreeTypes";
import { drawingObjectLabel, SERIES_NODE, treeLayers, layerId, nodesDrawings } from "./drawingObjectTree";
import { drawingSyncMode } from "../persistence/drawingSyncScope";
import { SeriesRow, useTreeShift } from "./SeriesRow";
import { TreeButton } from "./ObjectTreeControls";
import { useTreeDrag } from "./useTreeDrag";
import { cn } from "@/utils/cn";

export interface DrawingObjectRowsProps {
  tree: readonly DrawingObjectTreeNode[];
  selected: ReadonlySet<string>;
  setSelected: (ids: Iterable<string>) => void;
  collapsed: ReadonlySet<string>;
  toggleCollapsed: (id: string) => void;
  rename: RenameTarget | null;
  setRename: (target: RenameTarget | null) => void;
  drawingToolName: (tool: DrawingTool, englishName: string) => string;
  onCommitRename: () => void;
  onMoveNode: (nodeId: string, direction: "up" | "down") => void;
  actions: {
    canUngroup: boolean;
    copySelected: () => void;
    paste: () => void;
    targets: readonly { id: string; label: string; disabled: boolean }[];
    transferSelected: (mode: TransferMode, id: string) => void;
  };
  layers: ReturnType<typeof useTreeLayers>;
  onMoveNodeTo: (nodeId: string, targetId: Drop) => void;
  canMoveNode: (nodeId: string, direction: "up" | "down") => boolean;
  onSetSyncMode: (members: readonly Drawing[], mode: DrawingSyncMode) => void;
  onToggleLock: (scope: DrawingBulkScope) => void;
  onToggleVisibility: (scope: DrawingBulkScope) => void;
  onRemove: (scope: DrawingBulkScope) => void;
  chartTitle: string;
  chartLabel: React.ReactNode;
  candlesVisible: boolean;
  onToggleCandles: () => void;
}

export interface RowProps extends DrawingObjectRowsProps {
  select: (members: Drawing[], event: MouseEvent | KeyboardEvent) => void;
  openMenu: (members: Drawing[], event: MouseEvent, group?: string) => void;
  rowProps: ReturnType<typeof useTreeDrag>["rowProps"];
}

export function DrawingObjectRows(props: DrawingObjectRowsProps) {
  const { t } = useI18n();
  const shift = useTreeShift();
  const anchor = useRef<string | null>(null);
  const [menu, setMenu] = useState<(DrawingMenuState & { group?: string }) | null>(null);
  const [seriesSelected, setSeriesSelected] = useState(false);
  const { list, events, rowProps, preview, dragging } = useTreeDrag(id => {
    if (id === SERIES_NODE) selectSeries();
    else {
      const group = props.layers.groups.find(node => node.id === id);
      props.layers.selectGroup(group?.id);
      if (!group) props.setSelected([id]);
    }
  }, props.onMoveNodeTo);
  function selectSeries() {
    if (shift) return;
    props.layers.selectGroup();
    props.setSelected([]);
    setSeriesSelected(true);
  }
  useEffect(() => {
    if (props.selected.size) setSeriesSelected(false);
    if (props.selected.size !== 1 || dragging) return;
    const [id] = props.selected;
    anchor.current = id;
    const row = list.current?.querySelector<HTMLElement>('[data-selected="true"]');
    row?.scrollIntoView?.({ block: "nearest" });
  }, [props.selected, dragging]);

  const select = useTreeSelection(props, anchor, () => setSeriesSelected(false));
  const openMenu: RowProps["openMenu"] = (members, event, group) => {
    if ((event.target as HTMLElement).closest("input,button")) return;
    event.preventDefault();
    props.layers.selectGroup(group);
    if (!group && !members.every((item) => props.selected.has(item.id))) {
      props.setSelected(members.map((item) => item.id));
    }
    setMenu({ id: members[0]?.id ?? group!, group, x: event.clientX, y: event.clientY });
  };
  const rows = { ...props, select, openMenu, rowProps };
  return (
    <div ref={list} data-tree-list {...events} onMouseDown={event => {
      if (event.shiftKey && !(event.target as HTMLElement).closest("input")) event.preventDefault();
    }} className="relative min-h-0 flex-1 overflow-y-auto pt-1.5 pb-1"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          setSeriesSelected(false);
          props.layers.selectGroup();
          props.setSelected([]);
        }
      }}
    >
      {menu && <TreeContextMenu state={menu} props={props} close={() => setMenu(null)} />}
      {treeLayers(props.tree).map(node => node !== SERIES_NODE ? (
        <DrawingTreeNode key={node.kind === "group" ? node.id : node.drawing.id} node={node} props={rows} translate={t} />
      ) : (
        <SeriesRow key={SERIES_NODE} props={rows} shift={shift} selectSeries={selectSeries}
          seriesSelected={seriesSelected && !props.layers.active} />
      ))}
      {preview?.side === "inside" && (
        <div data-drop-folder className="pointer-events-none absolute right-0 z-20 h-[38px] border-2 border-[#2962ff]"
          style={{ top: preview.top, left: preview.indent }} />
      )}
      {preview && preview.side !== "inside" && (
        <div data-drop-line className="pointer-events-none absolute right-0 z-20 h-0.5 bg-[#2962ff]"
          style={{ top: preview.top - 1, left: preview.indent + 5 }}>
          <span className="absolute -top-1 -left-1 h-2.5 w-2.5 rounded-full border-2 border-[#2962ff] bg-terminal-panel" />
        </div>
      )}
    </div>
  );
}

function useTreeSelection(props: DrawingObjectRowsProps, anchor: React.RefObject<string | null>, clearSeries: () => void): RowProps["select"] {
  return (members, event) => {
    clearSeries();
    props.layers.selectGroup();
    const ids = members.map((item) => item.id);
    const additive = event.ctrlKey || event.metaKey;
    const next = new Set(additive ? props.selected : []);
    if (event.shiftKey) {
      const order = nodesDrawings(props.tree).map(item => item.id);
      const start = anchor.current && props.selected.has(anchor.current)
        ? order.indexOf(anchor.current) : -1;
      if (start >= 0) {
        const first = Math.min(start, order.indexOf(ids[0]));
        const last = Math.max(start, order.indexOf(ids[ids.length - 1]));
        for (const id of order.slice(first, last + 1)) next.add(id);
        props.setSelected(next);
        return;
      }
    }
    anchor.current = ids[0];
    const remove = ids.every((id) => next.has(id));
    for (const id of ids) {
      if (remove) next.delete(id);
      else next.add(id);
    }
    props.setSelected(next);
  };
}

function DrawingTreeNode({
  depth = 0,
  node,
  props,
  translate,
}: {
  depth?: number;
  node: DrawingObjectTreeNode;
  props: RowProps;
  translate: ReturnType<typeof useI18n>["t"];
}) {
  if (node.kind === "drawing") {
    return <DrawingRow depth={depth} drawing={node.drawing} props={props} translate={translate} />;
  }

  const isCollapsed = props.collapsed.has(node.id);
  const groupSelected = node.id === props.layers.active?.id;
  const editing = props.rename?.kind === "group" && props.rename.id === node.id;
  const { dragClassName, ...dragAttributes } = props.rowProps(node.id);
  return (
    <div data-depth={depth} data-object-group={node.id} className={cn(groupSelected && "bg-[#e2effa] dark:bg-brand/15", dragClassName)} {...dragAttributes}>
      <div
        className={cn(
          "group flex h-[38px] touch-none select-none cursor-pointer outline-none focus-visible:shadow-[inset_0_0_0_2px_#2962ff] items-center gap-1.5 px-3 text-[14px] hover:bg-terminal-hover",
          groupSelected && "bg-[#bbd9fc] font-medium hover:bg-[#bbd9fc] dark:bg-brand/30 dark:hover:bg-brand/35",
        )}
        tabIndex={0}
        role="button"
        aria-pressed={groupSelected}
        style={{ paddingLeft: depth * 36 + 6, paddingRight: 8 }}
        onClick={() => props.layers.selectGroup(node.id)}
        onDoubleClick={event => {
          if (node.drawings.length && !(event.target as HTMLElement).closest("button,input")) props.layers.setSettings(node.id);
        }}
        onContextMenu={(event) => props.openMenu(node.drawings, event, node.id)}
        onKeyDown={event => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") props.layers.selectGroup(node.id);
          if (event.key === "F2") props.setRename({ kind: "group", id: node.id, value: node.name });
        }}
      >
        <button
          type="button"
          aria-label={translate(isCollapsed ? "objectTree.expandGroup" : "objectTree.collapseGroup")}
          title={translate(isCollapsed ? "objectTree.expandGroup" : "objectTree.collapseGroup")}
          onClick={(event) => {
            event.stopPropagation();
            props.toggleCollapsed(node.id);
          }}
          className="text-ink-muted"
        >
          <ChevronDown size={14} className={cn("tv-chevron-spring", isCollapsed && "-rotate-90")} />
        </button>
        {!editing && <span className="relative">
          <Folder size={20} strokeWidth={1.25} />
          {node.drawings.some(d => drawingSyncMode(d) !== "chart-only") &&
            <Link2 size={11} className="absolute -bottom-1 -right-1 -rotate-45 text-ink-muted" />}
        </span>}
        {props.rename?.kind === "group" && props.rename.id === node.id
          ? <RenameInput target={props.rename} props={props} translate={translate} />
          : <span className="min-w-0 flex-1 truncate font-medium text-ink">{node.name}</span>}
        {!editing && <DrawingObjectRowActions members={node.drawings} props={props} groupId={node.id} />}
      </div>
      {!isCollapsed && node.children.map(child => (
        <DrawingTreeNode key={layerId(child)} depth={depth + 1} node={child} props={props} translate={translate} />
      ))}
    </div>
  );
}

function DrawingRow({
  depth,
  drawing,
  props,
  translate,
}: {
  depth: number;
  drawing: Drawing;
  props: RowProps;
  translate: ReturnType<typeof useI18n>["t"];
}) {
  const active = props.selected.has(drawing.id);

  const edit = useSetAtom(setEditingDrawingAtom);
  const icon = getDrawingToolManifestEntry(drawing.tool).iconKey;
  const { dragClassName, ...dragAttributes } = props.rowProps(drawing.id);
  return (
    <div
      className={cn(
        "group flex h-[38px] touch-none select-none cursor-pointer outline-none focus-visible:shadow-[inset_0_0_0_2px_#2962ff] items-center gap-2 pl-3 pr-2 text-[14px] hover:bg-terminal-hover",

        drawing.visible === false && "text-ink-faint",
        active && !props.layers.active && "bg-[#bbd9fc] font-medium hover:bg-[#bbd9fc] dark:bg-brand/30 dark:hover:bg-brand/35",
        dragClassName,
      )}
      tabIndex={0}
      role="button"
      aria-pressed={active}
      data-selected={active}
      onClick={(event) => props.select([drawing], event)}
      onKeyDown={(event) => selectWithKeyboard(event, props, [drawing])}
      onContextMenu={(event) => props.openMenu([drawing], event)}
      onDoubleClick={(event) => {
        if (!(event.target as HTMLElement).closest("input,button")) edit(drawing.id);
      }}
      style={{ paddingLeft: 12 + 36 * depth }}
      data-depth={depth}
      data-object-id={drawing.id}
      {...dragAttributes}
    >
      <span className="relative flex w-[34px] shrink-0 justify-end">
        <DrawingToolIcon iconKey={icon} size={24} />
        {drawingSyncMode(drawing) !== "chart-only" && (
          <Link2 size={11} className="absolute -bottom-0.5 -right-0.5 -rotate-45 text-ink-muted" />
        )}
      </span>
      {props.rename?.kind === "drawing" && props.rename.id === drawing.id
        ? <RenameInput target={props.rename} props={props} translate={translate} />
        : <DrawingName drawing={drawing} label={drawingObjectLabel(drawing, props.drawingToolName)} />}
      <DrawingObjectRowActions members={[drawing]} props={props} />
    </div>
  );
}

function DrawingObjectRowActions({ members, groupId, props }: {
  members: readonly Drawing[];
  groupId?: string;
  props: RowProps;
}) {
  const { t } = useI18n();
  const visible = !members.length || members.some(d => d.visible !== false);
  const locked = !!members.length && members.every(d => d.locked);
  const scope: DrawingBulkScope = groupId
    ? { kind: "group", groupId }
    : { kind: "object", drawingId: members[0].id };
  const onHover = "opacity-0 group-hover:opacity-100 focus-visible:opacity-100";
  return (
    <div className="ml-auto flex shrink-0 items-center gap-2">
      <TreeButton compact disabled={!members.length} className={locked ? "" : onHover} label={locked ? t("objectTree.unlock") : t("objectTree.lock")} onClick={() => groupId ? props.layers.toggle(members, "locked") : props.onToggleLock(scope)}>
        {locked ? <Lock size={14} /> : <LockOpen size={14} />}
      </TreeButton>
      <TreeButton compact disabled={!members.length} className={visible ? onHover : ""} label={visible ? t("objectTree.hide") : t("objectTree.show")} onClick={() => groupId ? props.layers.toggle(members, "visible") : props.onToggleVisibility(scope)}>
        {visible ? <Eye size={16} /> : <EyeOff size={16} />}
      </TreeButton>
      <TreeButton compact label={groupId ? t("objectTree.deleteGroup") : t("objectTree.delete")} onClick={() => groupId ? props.layers.remove(groupId) : props.onRemove(scope)}>
        <Trash2 size={14} strokeWidth={1.4} />
      </TreeButton>
    </div>
  );
}

function RenameInput({
  target,
  props,
  translate,
}: {
  target: RenameTarget;
  props: RowProps;
  translate: ReturnType<typeof useI18n>["t"];
}) {
  return (
    <input
      autoFocus
      onFocus={event => event.target.select()}
      value={target.value}
      onChange={(event) => props.setRename({ ...target, value: event.target.value })}
      onBlur={props.onCommitRename}
      onKeyDown={(event) => {
        if (event.key === "Enter") props.onCommitRename();
        if (event.key === "Escape") props.setRename(null);
      }}
      onClick={(event) => event.stopPropagation()}
      aria-label={translate(target.kind === "group" ? "objectTree.renameGroup" : "objectTree.renameDrawing")}
      className="min-w-0 flex-1 h-7 rounded-lg border-2 border-[#2962ff] bg-terminal-bg px-2 text-sm text-ink outline-hidden"
    />
  );
}

function selectWithKeyboard(event: KeyboardEvent, props: RowProps, members: Drawing[]) {
  if (event.target !== event.currentTarget) return;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    props.select(members, event);
  }
}
