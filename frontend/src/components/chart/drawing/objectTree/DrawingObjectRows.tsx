"use client";

import { useEffect, useRef, useState, type DragEvent, type MouseEvent, type KeyboardEvent } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { DrawingToolIcon } from "../DrawingToolIcon";
import { getDrawingToolManifestEntry } from "@/types/drawingToolManifest";
import { DrawingContextMenu, type DrawingMenuState } from "../../DrawingContextMenu";
import { resolvedChartTimeZoneAtom, setEditingDrawingAtom } from "@/store/chartStore";
import { useI18n } from "@/hooks/useI18n";
import { ChevronDown, Eye, EyeOff, Folder, Link2, Lock, LockOpen, MoreHorizontal, Trash2 } from "lucide-react";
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
  onMoveNodeTo: (nodeId: string, targetId: string) => void;
  canMoveNode: (nodeId: string, direction: "up" | "down") => boolean;
  onSetSyncMode: (members: readonly Drawing[], mode: DrawingSyncMode) => void;
  onToggleLock: (scope: DrawingBulkScope) => void;
  onToggleVisibility: (scope: DrawingBulkScope) => void;
  onRemove: (scope: DrawingBulkScope) => void;
  chartTitle: string;
  emptyLabel: string;
  candlesVisible: boolean;
  onToggleCandles: () => void;
}

interface RowProps extends DrawingObjectRowsProps {
  select: (members: Drawing[], event: MouseEvent | KeyboardEvent) => void;
  openMenu: (members: Drawing[], event: MouseEvent) => void;
  draggingId: string | null;
  dragOverId: string | null;
  dragStart: (event: DragEvent, id: string) => void;
  dragOver: (event: DragEvent, id: string) => void;
  dragEnd: () => void;
  drop: (event: DragEvent, targetId: string) => void;
  dragOffsetFor: (id: string) => number;
}

export function DrawingObjectRows(props: DrawingObjectRowsProps) {
  const { t } = useI18n();
  const anchor = useRef<string | null>(null);
  const [menu, setMenu] = useState<DrawingMenuState | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (props.selected.size !== 1) return;
    const [id] = props.selected;
    anchor.current = id;
    const row = list.current?.querySelector<HTMLElement>('[data-selected="true"]');
    row?.scrollIntoView?.({ block: "nearest" });
  }, [props.selected]);

  const select: RowProps["select"] = (members, event) => {
    const ids = members.map((item) => item.id);
    const additive = event.ctrlKey || event.metaKey;
    const next = new Set(additive ? props.selected : []);
    if (event.shiftKey) {
      const order = props.tree.flatMap((node) => node.kind === "group"
        ? node.drawings.map((item) => item.id)
        : [node.drawing.id]);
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
  const openMenu: RowProps["openMenu"] = (members, event) => {
    if ((event.target as HTMLElement).closest("input,button")) return;
    event.preventDefault();
    if (!members.every((item) => props.selected.has(item.id))) {
      props.setSelected(members.map((item) => item.id));
    }
    setMenu({ id: members[0].id, x: event.clientX, y: event.clientY });
  };
  const draggableIds = (id: string) => {
    const node = props.tree.find((candidate) => candidate.kind === "group" ? candidate.id === id : candidate.drawing.id === id);
    if (node?.kind === "group") return props.tree.map((candidate) => candidate.kind === "group" ? candidate.id : candidate.drawing.id);
    const group = props.tree.find((candidate) => candidate.kind === "group" && candidate.drawings.some((drawing) => drawing.id === id));
    if (group?.kind === "group") return group.drawings.map((drawing) => drawing.id);
    return props.tree.filter((candidate) => candidate.kind === "drawing").map((candidate) => candidate.drawing.id);
  };
  const dragStart = (event: DragEvent, id: string) => {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", id);
    setDraggingId(id);
    setDragOverId(id);
  };
  const dragOver = (event: DragEvent, id: string) => {
    if (!draggingId || draggingId === id || !draggableIds(draggingId).includes(id)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDragOverId(id);
  };
  const dragEnd = () => {
    setDraggingId(null);
    setDragOverId(null);
  };
  const drop = (event: DragEvent, targetId: string) => {
    event.preventDefault();
    const sourceId = draggingId ?? event.dataTransfer.getData("text/plain");
    if (sourceId && sourceId !== targetId && draggableIds(sourceId).includes(targetId)) {
      props.onMoveNodeTo(sourceId, targetId);
    }
    dragEnd();
  };
  const dragOffsetFor = (id: string) => {
    if (!draggingId || !dragOverId || id === draggingId) return 0;
    const order = draggableIds(draggingId);
    const from = order.indexOf(draggingId);
    const over = order.indexOf(dragOverId);
    const current = order.indexOf(id);
    if (from < 0 || over < 0 || current < 0) return 0;
    if (from < over && current > from && current <= over) return -38;
    if (from > over && current >= over && current < from) return 38;
    return 0;
  };
  const rows = { ...props, select, openMenu, draggingId, dragOverId, dragStart, dragOver, dragEnd, drop, dragOffsetFor };
  return (
    <div ref={list} className="min-h-0 flex-1 overflow-y-auto pt-1.5 pb-1"
      onClick={(event) => {
        if (event.target === event.currentTarget) props.setSelected([]);
      }}
    >
      {menu && <DrawingContextMenu state={menu} onClose={() => setMenu(null)} />}
      <div className="group flex h-[38px] items-center gap-2 px-4 text-[14px] font-medium text-ink">
        <span className="flex w-[34px] shrink-0 items-center"><TvCandlesIcon /></span>
        <span className="min-w-0 flex-1 truncate">{props.chartTitle}</span>
        <TreeButton compact label={`${props.candlesVisible ? t("chartParity.hide") : t("chartParity.show")} ${props.chartTitle}`} onClick={props.onToggleCandles}>
          {props.candlesVisible ? <Eye size={14} /> : <EyeOff size={14} />}
        </TreeButton>
      </div>
      {props.tree.length === 0 ? (
        <div className="px-4 py-6 text-center text-xs text-ink-faint">{props.emptyLabel}</div>
      ) : (
        props.tree.map((node) => (
          <DrawingTreeNode key={node.kind === "group" ? node.id : node.drawing.id} node={node} props={rows} translate={t} />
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
  props: RowProps;
  translate: ReturnType<typeof useI18n>["t"];
}) {
  if (node.kind === "drawing") {
    return <DrawingRow drawing={node.drawing} props={props} translate={translate} />;
  }

  const isCollapsed = props.collapsed.has(node.id);
  const groupSelected = node.drawings.every((drawing) => props.selected.has(drawing.id));
  const { dragClassName, ...dragAttributes } = rowDragProps(node.id, props);
  return (
    <div data-object-group={node.id}>
      <div
        className={cn(
          "group flex h-[38px] cursor-pointer items-center gap-1.5 px-3 text-[14px] hover:bg-terminal-hover",
          groupSelected && "bg-brand/15 font-medium hover:bg-brand/20",
          dragClassName,
        )}
        tabIndex={0}
        role="button"
        aria-pressed={groupSelected}
        onClick={(event) => props.select(node.drawings, event)}
        onContextMenu={(event) => props.openMenu(node.drawings, event)}
        onKeyDown={(event) => selectWithKeyboard(event, props, node.drawings)}
        draggable
        {...dragAttributes}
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
        <DrawingRow key={drawing.id} drawing={drawing} props={props} translate={translate} />
      ))}
    </div>
  );
}

function rowDragProps(id: string, props: RowProps) {
  return {
    "data-dragging": props.draggingId === id ? "true" : undefined,
    "data-drag-over": props.dragOverId === id && props.draggingId !== id ? "true" : undefined,
    onDragStart: (event: DragEvent) => props.dragStart(event, id),
    onDragOver: (event: DragEvent) => props.dragOver(event, id),
    onDrop: (event: DragEvent) => props.drop(event, id),
    onDragEnd: props.dragEnd,
    style: { transform: props.dragOffsetFor(id) ? `translateY(${props.dragOffsetFor(id)}px)` : undefined },
    dragClassName: cn(
      "will-change-transform transition-[transform,opacity,background-color] duration-150 ease-out",
      props.draggingId === id && "opacity-45",
      props.dragOverId === id && props.draggingId !== id && "border-t-2 border-brand",
    ),
  };
}

function DrawingRow({
  drawing,
  props,
  translate,
}: {
  drawing: Drawing;
  props: RowProps;
  translate: ReturnType<typeof useI18n>["t"];
}) {
  const active = props.selected.has(drawing.id);
  const edit = useSetAtom(setEditingDrawingAtom);
  const icon = getDrawingToolManifestEntry(drawing.tool).iconKey;
  const { dragClassName, ...dragAttributes } = rowDragProps(drawing.id, props);
  return (
    <div
      className={cn(
        "group flex h-[38px] cursor-pointer items-center gap-2 px-3 text-[14px] hover:bg-terminal-hover",
        drawing.group && "ml-5 border-l border-terminal-border",
        drawing.visible === false && "text-ink-faint",
        active && "bg-brand/15 font-medium hover:bg-brand/20",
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
      data-object-id={drawing.id}
      draggable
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
        : <span className="min-w-0 flex-1 truncate">{drawingObjectLabel(drawing, props.drawingToolName)}</span>}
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
  return <span data-object-updated-at className="shrink-0 text-xs text-ink-muted group-hover:sr-only group-focus-within:sr-only">{date}</span>;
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
  props: RowProps;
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
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [menuOpen]);

  return (
    <div className={cn(
      "ml-auto flex shrink-0 items-center",
      isActive || menuOpen || locked || !visible ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100",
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
      <div ref={menuRef} className="relative">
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
  props: RowProps;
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

function selectWithKeyboard(event: KeyboardEvent, props: RowProps, members: Drawing[]) {
  if (event.target !== event.currentTarget) return;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    props.select(members, event);
  }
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
