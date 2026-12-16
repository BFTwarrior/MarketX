"use client";

import { useEffect, useRef, useState, type PointerEvent, type MouseEvent } from "react";

import { SERIES_NODE, type Drop } from "./drawingObjectTree";

type Slot = { id: string; top: number; height: number; depth: number; group: boolean; parent?: string };
type Gesture = {
  pointer: number;
  x: number;
  y: number;
  scroll: number;
  rows: Slot[];
  from: number;
  row: HTMLElement;
  ghost?: HTMLElement;
};
type Preview = Drop & { source: string; top: number; indent: number };

function measure(list: HTMLElement, row: HTMLElement, event: PointerEvent): Gesture {
  const items = Array.from(list.querySelectorAll<HTMLElement>("[data-tree-node]"));
  const rows = items.map(item => {
    const group = item.hasAttribute("data-object-group");
    const { top, height } = item.getBoundingClientRect();
    return {
      id: item.dataset.treeNode!, top, height: group ? 38 : height, group,
      depth: Number(item.dataset.depth ?? 0),
      parent: item.parentElement?.closest<HTMLElement>("[data-object-group]")?.dataset.objectGroup,
    };
  });
  return {
    pointer: event.pointerId, x: event.clientX, y: event.clientY, scroll: list.scrollTop,
    rows, from: items.indexOf(row), row,
  };
}

function position(gesture: Gesture, panel: HTMLElement, x: number, y: number): Preview | null {
  const { from, rows } = gesture;
  const bounds = panel.getBoundingClientRect();
  if (x < bounds.left || x >= bounds.right || y < bounds.top || y >= bounds.bottom) return null;
  const cursor = y + panel.scrollTop - gesture.scroll;
  const source = rows[from].id;
  const last = rows[rows.length - 1];
  const hit = rows.find(row => cursor < row.top + row.height) ?? last;
  const relative = cursor - hit.top;
  const inside = hit.group && relative >= 9 && relative <= 29;
  let side: Drop["side"] = inside ? "inside" : relative < hit.height / 2 ? "before" : "after";
  if (!inside && relative === hit.height / 2 && rows.indexOf(hit) < from) side = "before";
  let target = hit;
  let edge = target.top + (side === "after" ? target.height : 0);
  if (side === "after" && hit.group && source !== SERIES_NODE && cursor < hit.top + hit.height) {
    const first = rows[rows.indexOf(hit) + 1];
    if (first?.parent === hit.id) { target = first; side = "before"; }
    else side = "inside";
  }
  // A shallow pointer or the blank area below the list exits the last group.
  while (target.parent && (source === SERIES_NODE || cursor >= last.top + last.height ||
      (side === "after" && x < bounds.left + 36 * target.depth))) {
    const parent = rows.find(row => row.id === target.parent);
    if (!parent) break;
    target = parent;
  }
  if (target.id === source) {
    if (!target.parent || x >= bounds.left + 36 * target.depth) return null;
    target = rows.find(row => row.id === target.parent)!;
    side = "after";
  }
  let ancestor = target.parent;
  while (ancestor) {
    if (ancestor === source) return null;
    ancestor = rows.find(row => row.id === ancestor)?.parent;
  }
  if (side === "after" && target.group) {
    const following = rows.slice(rows.indexOf(target) + 1).find(row => row.depth <= target.depth);
    edge = following?.top ?? last.top + last.height;
  } else edge = target.top + (side === "after" ? target.height : 0);
  return { source, target: target.id, side, indent: target.depth * 36, top: edge - bounds.top + gesture.scroll };
}

// One inert copy follows the pointer outside the scroll container. It cannot
// participate in hit testing, keyboard navigation or subsequent measurements.
function createGhost(source: HTMLElement) {
  const row = source.hasAttribute("data-object-group") ? source.firstElementChild! : source;
  const ghost = row.cloneNode(true) as HTMLElement;
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  ghost.removeAttribute("data-tree-node");
  ghost.removeAttribute("data-object-id");
  ghost.removeAttribute("data-selected");
  ghost.removeAttribute("tabindex");
  ghost.querySelectorAll("button, input, [role=tooltip]").forEach(item => item.remove());
  ghost.setAttribute("data-tree-ghost", "");
  Object.assign(ghost.style, {
    position: "fixed", left: "0", top: "0", margin: "0", zIndex: "200",
    width: row.getBoundingClientRect().width + "px", opacity: "0.5",
    pointerEvents: "none", backgroundColor: "#bbd9fc",
  });
  document.body.appendChild(ghost);
  return ghost;
}

export function useTreeDrag(select: (source: string) => void, move: (id: string, drop: Drop) => void) {
  const list = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [dragging, setDragging] = useState<string>();
  const suppressClick = useRef(false);
  const frame = useRef<number | undefined>(undefined);

  function cancel() {
    gesture.current?.ghost?.remove();
    gesture.current = null;
    if (frame.current != null) cancelAnimationFrame(frame.current);
    frame.current = undefined;
    if (list.current) list.current.style.cursor = "";
    setDragging(undefined);
    setPreview(null);
  }

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel();
    };
    document.addEventListener("keydown", escape);
    window.addEventListener("blur", cancel);
    return () => {
      gesture.current?.ghost?.remove();
      document.removeEventListener("keydown", escape);
      window.removeEventListener("blur", cancel);
      if (frame.current != null) cancelAnimationFrame(frame.current);
    };
  }, []);

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary || !list.current) return;
    suppressClick.current = false;
    const hit = event.target as HTMLElement;
    if (hit.closest("button, input, [contenteditable=true]")) return;
    const row = hit.closest<HTMLElement>("[data-tree-node]");
    if (!row || !list.current.contains(row) || row.getAttribute("aria-disabled") === "true" || event.shiftKey) return;
    gesture.current = measure(list.current, row, event);
  }

  function update(current: Gesture, x: number, y: number) {
    const panel = list.current;
    if (!panel || gesture.current !== current) return;
    const next = position(current, panel, x, y);
    if (current.ghost) current.ghost.style.transform = `translate3d(${x}px,${y}px,0)`;
    panel.style.cursor = next ? "grabbing" : "not-allowed";
    setPreview(previous => previous?.top === next?.top && previous?.target === next?.target && previous?.side === next?.side ? previous : next);
    const bounds = panel.getBoundingClientRect();
    if (x < bounds.left || x >= bounds.right || y < bounds.top || y >= bounds.bottom) return;
    const speed = y < bounds.top + 24 ? -6 : y > bounds.bottom - 24 ? 6 : 0;
    if (speed && (speed < 0 ? panel.scrollTop > 0 : panel.scrollTop + panel.clientHeight < panel.scrollHeight)) {
      frame.current = requestAnimationFrame(() => {
        panel.scrollTop += speed;
        update(current, x, y);
      });
    }
  }

  function drag(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (!current || current.pointer !== event.pointerId) return;
    if (!current.ghost) {
      if (Math.hypot(event.clientX - current.x, event.clientY - current.y) < 4) return;
      current.ghost = createGhost(current.row);
      setDragging(current.rows[current.from].id);
      select(current.rows[current.from].id);
      suppressClick.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (frame.current != null) cancelAnimationFrame(frame.current);
    update(current, event.clientX, event.clientY);
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (!current || current.pointer !== event.pointerId) return;
    cancel();
    if (!current.ghost) return;
    const result = position(current, event.currentTarget, event.clientX, event.clientY);
    if (result && result.source !== result.target) move(result.source, result);
  }

  function rowProps(id: string) {
    const lifted = dragging === id;
    return {
      "data-tree-node": id,
      "data-dragging": lifted ? "true" : undefined,
      dragClassName: lifted ? "bg-[#bbd9fc] dark:bg-brand/30" : "",
    };
  }

  return {
    list, rowProps, preview, dragging,
    events: {
      onPointerDown: start, onPointerMove: drag, onPointerUp: finish,
      onPointerCancel: cancel,
      onLostPointerCapture(event: PointerEvent) {
        if (event.target === event.currentTarget) cancel();
      },
      onPointerLeave: () => { if (!gesture.current?.ghost) cancel(); },
      onClickCapture(event: MouseEvent) {
        if (!suppressClick.current || event.detail === 0) return;
        suppressClick.current = false;
        event.stopPropagation();
        event.preventDefault();
      },
    },
  };
}
