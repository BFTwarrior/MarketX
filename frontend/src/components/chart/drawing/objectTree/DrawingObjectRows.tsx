"use client";

import { useState } from "react";
import { useAtomValue } from "jotai";
import { resolvedChartTimeZoneAtom } from "@/store/chartStore";
import { useI18n } from "@/hooks/useI18n";
import { ChevronDown, Eye, EyeOff, Folder, Lock, LockOpen, MoreHorizontal, Trash2 } from "lucide-react";
import type { Drawing, DrawingSyncMode, DrawingTool } from "@/types";
import type { DrawingObjectTreeNode } from "./drawingObjectTree";
import type { DrawingBulkScope } from "../bulk/drawingBulkOperations";
import type { RenameTarget } from "./objectTreeTypes";
import { drawingObjectLabel } from "./drawingObjectTree";
import { drawingSyncMode, DRAWING_SYNC_MODE_OPTIONS } from "../persistence/drawingSyncScope";
import { MenuAction, TreeButton } from "./ObjectTreeControls";
import { cn } from "@/utils/cn";

interface DrawingObjectRowsProps {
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
  canMoveNode: (nodeId: string, direction: "up" | "down") => boolean;
  onSetSyncMode: (members: readonly Drawing[], mode: DrawingSyncMode) => void;
  onToggleLock: (scope: DrawingBulkScope) => void;
  onToggleVisibility: (scope: DrawingBulkScope) => void;
  onRemove: (scope: DrawingBulkScope) => void;
  chartTitle: string;
  emptyLabel: string;
}

export function DrawingObjectRows(props: DrawingObjectRowsProps) {
  const { t } = useI18n();
  return (
    <div className="min-h-0 flex-1 overflow-y-auto pt-4 pb-1">
      <div className="flex h-[38px] items-center gap-2 px-4 text-[14px] font-medium text-ink">
        <span className="flex w-[34px] shrink-0 items-center"><TvCandlesIcon /></span>
        <span className="min-w-0 flex-1 truncate">{props.chartTitle}</span>
      </div>
      {props.tree.length === 0 ? (
        <div className="px-4 py-6 text-center text-xs text-ink-faint">{props.emptyLabel}</div>
      ) : (
        props.tree.map((node) => (
          <DrawingTreeNode key={node.kind === "group" ? node.id : node.drawing.id} node={node} props={props} translate={t} />
        ))
      )}
    </div>
  );
}

function DrawingTreeNode({
  node,
  props,
  translate,
}: {
  node: DrawingObjectTreeNode;
  props: DrawingObjectRowsProps;
  translate: ReturnType<typeof useI18n>["t"];
}) {
  if (node.kind === "drawing") {
    return (
      <div
        className={cn(
          "group flex h-[38px] cursor-pointer items-center gap-2 px-3 text-[14px] hover:bg-terminal-hover",
          props.selected.has(node.drawing.id) && "bg-[#f0f3fa] dark:bg-[#2a2e39]",
        )}
        onClick={(event) => props.setSelected(event.ctrlKey || event.metaKey ? toggleId(props.selected, node.drawing.id) : [node.drawing.id])}
        data-object-id={node.drawing.id}
      >
        <TvDrawingLineIcon />
        {props.rename?.kind === "drawing" && props.rename.id === node.drawing.id
          ? <RenameInput target={props.rename} props={props} translate={translate} />
          : <span className="min-w-0 flex-1 truncate text-ink">{drawingObjectLabel(node.drawing, props.drawingToolName)}</span>}
        <DrawingModifiedDate value={node.drawing.updatedAt} />
        <DrawingObjectRowActions
          members={[node.drawing]}
          nodeId={node.drawing.id}
          isActive={props.selected.has(node.drawing.id)}
          props={props}
          onRename={() => props.setRename({ kind: "drawing", id: node.drawing.id, value: node.drawing.name ?? "" })}
        />
      </div>
    );
  }

  const isCollapsed = props.collapsed.has(node.id);
  const groupSelected = node.drawings.every((drawing) => props.selected.has(drawing.id));
  return (
    <div data-object-group={node.id}>
      <div
        className={cn(
          "group flex h-[38px] cursor-pointer items-center gap-1.5 px-3 text-[14px] hover:bg-terminal-hover",
          groupSelected && "bg-[#f0f3fa] dark:bg-[#2a2e39]",
        )}
        onClick={() => props.setSelected(node.drawings.map((drawing) => drawing.id))}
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
        <Folder size={14} className="shrink-0 text-ink-muted" />
        {props.rename?.kind === "group" && props.rename.id === node.id
          ? <RenameInput target={props.rename} props={props} translate={translate} />
          : <span className="min-w-0 flex-1 truncate font-medium text-ink">{node.name}</span>}
        <DrawingObjectRowActions
          members={node.drawings}
          nodeId={node.id}
          isActive={groupSelected}
          props={props}
          onRename={() => props.setRename({ kind: "group", id: node.id, value: node.name })}
        />
      </div>
      {!isCollapsed && node.drawings.map((drawing) => (
        <GroupedDrawingRow key={drawing.id} drawing={drawing} props={props} translate={translate} />
      ))}
    </div>
  );
}

function GroupedDrawingRow({
  drawing,
  props,
  translate,
}: {
  drawing: Drawing;
  props: DrawingObjectRowsProps;
  translate: ReturnType<typeof useI18n>["t"];
}) {
  const active = props.selected.has(drawing.id);
  return (
    <div
      className={cn(
        "group ml-5 flex h-[38px] cursor-pointer items-center gap-2 border-l border-terminal-border px-2.5 text-[14px] hover:bg-terminal-hover",
        active && "bg-[#f0f3fa] dark:bg-[#2a2e39]",
      )}
      onClick={(event) => props.setSelected(event.ctrlKey || event.metaKey ? toggleId(props.selected, drawing.id) : [drawing.id])}
      data-object-id={drawing.id}
    >
      <TvDrawingLineIcon />
      {props.rename?.kind === "drawing" && props.rename.id === drawing.id
        ? <RenameInput target={props.rename} props={props} translate={translate} />
        : <span className="min-w-0 flex-1 truncate text-ink">{drawingObjectLabel(drawing, props.drawingToolName)}</span>}
      <DrawingModifiedDate value={drawing.updatedAt} />
      <DrawingObjectRowActions
        members={[drawing]}
        nodeId={drawing.id}
        isActive={active}
        props={props}
        onRename={() => props.setRename({ kind: "drawing", id: drawing.id, value: drawing.name ?? "" })}
      />
    </div>
  );
}

function DrawingModifiedDate({ value }: { value?: number }) {
  const { locale } = useI18n();
  const timeZone = useAtomValue(resolvedChartTimeZoneAtom);
  let date = "—";
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    try {
      date = new Intl.DateTimeFormat(locale, { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(value);
    } catch {
      date = "—";
    }
  }
  return <span data-object-updated-at className="shrink-0 text-xs text-ink-muted">{date}</span>;
}

function DrawingObjectRowActions({
  members,
  nodeId,
  isActive,
  props,
  onRename,
}: {
  members: readonly Drawing[];
  nodeId: string;
  isActive: boolean;
  props: DrawingObjectRowsProps;
  onRename: () => void;
}) {
  const { t, drawingSyncModeText } = useI18n();
  const firstMember = members[0];
  const visible = members.some((drawing) => drawing.visible !== false);
  const locked = members.length > 0 && members.every((drawing) => drawing.locked);
  const mode = drawingSyncMode(firstMember);
  const scope: DrawingBulkScope = members.length > 1 && firstMember?.group
    ? { kind: "group", groupId: firstMember.group.id }
    : { kind: "object", drawingId: firstMember.id };
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className={cn(
      "ml-auto flex shrink-0 items-center",
      isActive || menuOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100",
    )}>
      <TreeButton compact label={locked ? t("objectTree.unlock") : t("objectTree.lock")} onClick={() => props.onToggleLock(scope)}>
        {locked ? <Lock size={13} /> : <LockOpen size={13} />}
      </TreeButton>
      <TreeButton compact label={visible ? t("objectTree.hide") : t("objectTree.show")} onClick={() => props.onToggleVisibility(scope)}>
        {visible ? <Eye size={14} /> : <EyeOff size={14} />}
      </TreeButton>
      <TreeButton compact label={members.length > 1 ? t("objectTree.deleteGroup") : t("objectTree.delete")} onClick={() => props.onRemove(scope)}>
        <Trash2 size={13} />
      </TreeButton>
      <div className="relative">
        <TreeButton compact label={t("drawingToolbar.more")} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
          <MoreHorizontal size={15} />
        </TreeButton>
        {menuOpen && (
          <div className="popover-panel absolute right-0 top-full z-50 w-44 rounded-sm border border-terminal-border bg-terminal-panel-2 p-1 shadow-xl">
            <MenuAction label={t("objectTree.rename")} onClick={() => closeThen(onRename, setMenuOpen)} />
            <MenuAction label={t("objectTree.moveUp")} disabled={!props.canMoveNode(nodeId, "up")} onClick={() => closeThen(() => props.onMoveNode(nodeId, "up"), setMenuOpen)} />
            <MenuAction label={t("objectTree.moveDown")} disabled={!props.canMoveNode(nodeId, "down")} onClick={() => closeThen(() => props.onMoveNode(nodeId, "down"), setMenuOpen)} />
            <div className="my-1 border-t border-terminal-border" />
            {DRAWING_SYNC_MODE_OPTIONS.map((option) => (
              <MenuAction
                key={option.id}
                label={(option.id === mode ? "✓ " : "") + drawingSyncModeText(option.id, option).label}
                onClick={() => closeThen(() => props.onSetSyncMode(members, option.id), setMenuOpen)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function RenameInput({
  target,
  props,
  translate,
}: {
  target: RenameTarget;
  props: DrawingObjectRowsProps;
  translate: ReturnType<typeof useI18n>["t"];
}) {
  return (
    <input
      autoFocus
      value={target.value}
      onChange={(event) => props.setRename({ ...target, value: event.target.value })}
      onBlur={props.onCommitRename}
      onKeyDown={(event) => {
        if (event.key === "Enter") props.onCommitRename();
        if (event.key === "Escape") props.setRename(null);
      }}
      onClick={(event) => event.stopPropagation()}
      aria-label={translate(target.kind === "group" ? "objectTree.renameGroup" : "objectTree.renameDrawing")}
      className="min-w-0 flex-1 rounded-sm border border-brand bg-terminal-bg px-1 py-0.5 text-xs text-ink outline-hidden"
    />
  );
}

function closeThen(action: () => void, close: (open: boolean) => void) {
  action();
  close(false);
}

function toggleId(values: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(values);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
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
