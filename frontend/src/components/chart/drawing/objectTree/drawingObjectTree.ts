import type { Drawing, DrawingTool } from "../../../../types";
import { getDrawingToolManifestEntry } from "../../../../types/drawingToolManifest";
import { uid } from "../../../../utils/id";

export const MAX_DRAWING_OBJECT_NAME_LENGTH = 120;

export function normalizeDrawingObjectName(value: string): string | undefined {
  const normalized = value.trim().slice(0, MAX_DRAWING_OBJECT_NAME_LENGTH);
  return normalized || undefined;
}

export function drawingObjectLabel(
  drawing: { name?: string; tool: DrawingTool },
  resolveToolName?: (tool: DrawingTool, englishName: string) => string,
): string {
  const customName = normalizeDrawingObjectName(drawing.name ?? "");
  if (customName) return customName;
  const englishName = getDrawingToolManifestEntry(
    drawing.tool as DrawingTool,
  ).displayName;
  return resolveToolName
    ? resolveToolName(drawing.tool, englishName)
    : englishName;
}

export const SERIES_NODE = "__price_series__";
export type Folder = { id: string; name: string; parent?: string; zIndex: number; aboveSeries?: boolean };
export type GroupNode = Folder & { kind: "group"; drawings: Drawing[]; children: DrawingObjectTreeNode[] };
export type DrawingObjectTreeNode = { kind: "drawing"; drawing: Drawing } | GroupNode;
export type Layer = DrawingObjectTreeNode | typeof SERIES_NODE;
export type Drop = { target: string; side: "before" | "after" | "inside" };
export type TreeChange = { folders: Folder[]; order: Map<string, Pick<Drawing, "zIndex" | "aboveSeries" | "group">> };

export function layerId(node: Layer): string {
  if (node === SERIES_NODE) return node;
  return node.kind === "group" ? node.id : node.drawing.id;
}

export function flatten(tree: readonly DrawingObjectTreeNode[]): DrawingObjectTreeNode[] {
  return tree.flatMap(node => node.kind === "group" ? [node, ...flatten(node.children)] : [node]);
}

function rank(node: DrawingObjectTreeNode) {
  return node.kind === "drawing" ? node.drawing : node;
}

// Folders have their own identities, including when no drawing points to them.
// Import older member-only groups without creating placeholder drawings.
export function buildDrawingObjectTree(drawings: readonly Drawing[], folders: readonly Folder[] = []) {
  const groups = new Map<string, GroupNode>();
  const roots: DrawingObjectTreeNode[] = [];
  function ensure(folder: Folder) {
    if (!groups.has(folder.id)) groups.set(folder.id, { ...folder, kind: "group", children: [], drawings: [] });
    return groups.get(folder.id)!;
  }
  for (const folder of folders) ensure(folder);
  for (const drawing of drawings) {
    const group = drawing.group && ensure({ ...drawing.group, zIndex: drawing.zIndex ?? 0, aboveSeries: drawing.aboveSeries });
    (group ? group.children : roots).push({ kind: "drawing", drawing });
  }
  for (const group of groups.values()) {
    const parent = group.parent && groups.get(group.parent);
    const seen = new Set([group.id]);
    let ancestor = parent;
    while (ancestor && !seen.has(ancestor.id)) {
      seen.add(ancestor.id);
      ancestor = ancestor.parent && groups.get(ancestor.parent);
    }
    if (parent && !ancestor && seen.size <= 32) parent.children.push(group);
    else roots.push(group);
  }
  function prepare(nodes: DrawingObjectTreeNode[]) {
    for (const node of nodes) {
      if (node.kind !== "group") continue;
      prepare(node.children);
      node.drawings = nodesDrawings(node.children);
      if (node.drawings.length) {
        node.zIndex = node.drawings[0].zIndex ?? 0;
        node.aboveSeries = node.drawings[0].aboveSeries;
      }
    }
    nodes.sort((a, b) => Number(!!rank(b).aboveSeries) - Number(!!rank(a).aboveSeries)
      || (rank(b).zIndex ?? 0) - (rank(a).zIndex ?? 0));
  }
  prepare(roots);
  return roots;
}

export function nodesDrawings(nodes: readonly DrawingObjectTreeNode[]) {
  return nodes.flatMap(node => node.kind === "group" ? node.drawings : [node.drawing]);
}

export function treeLayers(tree: readonly DrawingObjectTreeNode[]): Layer[] {
  return [...tree.filter(node => rank(node).aboveSeries), SERIES_NODE, ...tree.filter(node => !rank(node).aboveSeries)];
}

function locate(nodes: Layer[], id: string, parent?: GroupNode): { nodes: Layer[]; index: number; parent?: GroupNode } | undefined {
  for (const [index, node] of nodes.entries()) {
    if (layerId(node) === id) return { nodes, index, parent };
    if (node !== SERIES_NODE && node.kind === "group") {
      const found = locate(node.children, id, node);
      if (found) return found;
    }
  }
}

export function serializeLayers(layers: Layer[]): TreeChange {
  const order: TreeChange["order"] = new Map();
  const folders: Folder[] = [];
  let aboveSeries = true;
  let zIndex = 0;
  function visit(items: Layer[], parent?: GroupNode) {
    for (const item of items) {
      if (item === SERIES_NODE) aboveSeries = false;
      else if (item.kind === "group") {
        folders.push({ id: item.id, name: item.name, parent: parent?.id, zIndex, aboveSeries });
        visit(item.children, item);
        if (!item.children.length) zIndex--;
      } else {
        const group = parent && { id: parent.id, name: parent.name };
        order.set(item.drawing.id, { group, zIndex: zIndex--, aboveSeries });
      }
    }
  }
  visit(layers);
  for (const value of order.values()) value.zIndex = value.zIndex! - zIndex;
  for (const folder of folders) folder.zIndex -= zIndex;
  return { order, folders };
}

export function moveLayer(layers: Layer[], id: string, drop: Drop): TreeChange | undefined {
  if (drop.target === id) return;
  const source = locate(layers, id);
  if (!source) return;
  const [moving] = source.nodes.splice(source.index, 1);
  // Looking up the destination after removal also rules out descendant cycles.
  const destination = locate(layers, drop.target);
  if (!destination) return;
  const target = destination.nodes[destination.index];
  const inside = drop.side === "inside";
  if (inside && (target === SERIES_NODE || target.kind !== "group")) return;
  const parent = inside && target !== SERIES_NODE && target.kind === "group" ? target : destination.parent;
  if (parent && moving === SERIES_NODE) return;
  const siblings: Layer[] = parent?.children ?? layers;
  const index = inside ? siblings.length : destination.index + Number(drop.side === "after");
  if (siblings === source.nodes && index === source.index) return;
  siblings.splice(index, 0, moving);
  return serializeLayers(layers);
}

export function neighbor(layers: Layer[], id: string, direction: "up" | "down"): Drop | undefined {
  const source = locate(layers, id);
  if (!source) return;
  const other = source.nodes[source.index + (direction === "up" ? -1 : 1)];
  if (other) return { target: layerId(other), side: direction === "up" ? "before" : "after" };
}

export function wrapSelection(layers: Layer[], selected: ReadonlySet<string>, activeGroup?: string) {
  const ids = activeGroup ? new Set([activeGroup]) : selected;
  const first = [...ids].map(id => locate(layers, id)).find(Boolean);
  if (!first) return;
  const children = first.nodes.filter((node): node is DrawingObjectTreeNode => node !== SERIES_NODE && ids.has(layerId(node)));
  if (!children.length || children.length !== ids.size) return;
  const names = new Set(serializeLayers(layers).folders.map(folder => folder.name));
  let number = 1;
  while (names.has("Group " + number)) number++;
  const id = uid("group");
  const group: GroupNode = { kind: "group", id, name: "Group " + number, children, drawings: nodesDrawings(children), zIndex: 0 };
  const position = first.nodes.indexOf(children[0]);
  const others = first.nodes.filter(node => !ids.has(layerId(node)));
  others.splice(position, 0, group);
  first.nodes.splice(0, first.nodes.length, ...others);
  return { change: serializeLayers(layers), id };
}

export function editFolder(layers: Layer[], id: string, action: "remove" | "unwrap" | "rename", name?: string) {
  const found = locate(layers, id);
  if (!found) return;
  const node = found.nodes[found.index];
  if (node === SERIES_NODE || node.kind !== "group") return;
  if (action === "rename" && name) node.name = name;
  else if (action === "unwrap") found.nodes.splice(found.index, 1, ...node.children);
  else if (action === "remove") found.nodes.splice(found.index, 1);
  return serializeLayers(layers);
}