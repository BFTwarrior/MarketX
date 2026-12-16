import { useDrawingBulkActions } from "../bulk/useDrawingBulkActions";
import { drawingClipboard } from "../history/ClipboardManager";
import { useMemo, useState } from "react";
import { atom, useAtom, useSetAtom, useStore } from "jotai";
import { localStore } from "@/services/storage";
import { updateDrawingAtom, drawingsAtom, addDrawingAtom, batchUpdateDrawingsAtom, removeDrawingAtom, setSelectedDrawingIdsAtom } from "@/store/chartStore";
import type { Drawing } from "@/types";
import { buildDrawingBulkPatchChanges, type DrawingBulkPatch } from "../bulk/drawingBulkOperations";
import { BatchPropertyChangeCommand, drawingCommandManager } from "../history/CommandManager";
import { canGroupDrawingsBySyncMode } from "../persistence/drawingSyncScope";
import { buildDrawingObjectTree, editFolder, flatten, moveLayer, neighbor, serializeLayers, treeLayers, wrapSelection } from "./drawingObjectTree";
import type { Drop, Folder, TreeChange } from "./drawingObjectTree";

const folderCache = atom<Record<string, Folder[]>>({});

function readFolders(key: string): Folder[] {
  const source = localStore.has(key) ? key : key.replace(/^marketx\.tree\.v1\./, "marketx:tree:v1:");
  const data = localStore.get<unknown>(source, []);
  return Array.isArray(data) ? data.filter(item => item && typeof item.id === "string" && typeof item.name === "string"
    && Number.isFinite(item.zIndex) && (item.parent === undefined || typeof item.parent === "string")) : [];
}

function useFolders(key: string) {
  const [cache, setCache] = useAtom(folderCache);
  const folders = useMemo(() => cache[key] ?? readFolders(key), [cache, key]);
  function write(next: Folder[]) {
    localStore.set(key, next);
    setCache(previous => ({ ...previous, [key]: next }));
  }
  return { folders, write };
}

function useLayerHistory(drawings: readonly Drawing[], folders: Folder[], write: (value: Folder[]) => void) {
  const batch = useSetAtom(batchUpdateDrawingsAtom);
  const add = useSetAtom(addDrawingAtom);
  const remove = useSetAtom(removeDrawingAtom);
  const select = useSetAtom(setSelectedDrawingIdsAtom);
  return (next: TreeChange | undefined, label: string, deleted: Drawing[] = []) => {
    if (!next) return;
    const changed = drawings.flatMap(d => {
      const patch = next.order.get(d.id);
      if (!patch || (patch.group?.id === d.group?.id && patch.group?.name === d.group?.name
        && patch.zIndex === d.zIndex && !!patch.aboveSeries === !!d.aboveSeries)) return [];
      return [{ id: d.id, patch, old: { group: d.group, zIndex: d.zIndex, aboveSeries: d.aboveSeries } }];
    });
    drawingCommandManager.execute({
      label,
      execute() {
        if (deleted.length) select([]);
        deleted.forEach(d => remove(d.id));
        if (changed.length) batch(changed);
        write(next.folders);
      },
      undo() {
        deleted.forEach(d => add(d));
        if (changed.length) batch(changed.map(({ id, old }) => ({ id, patch: old })));
        write(folders);
      },
    });
  };
}

export function useTreeLayers(drawings: readonly Drawing[], selected: ReadonlySet<string>, key: string) {
  const { folders, write } = useFolders("marketx.tree.v1." + key);
  const update = useSetAtom(updateDrawingAtom);
  const batch = useSetAtom(batchUpdateDrawingsAtom);
  const [settings, setSettings] = useState<string>();
  const bulk = useDrawingBulkActions();
  const store = useStore();
  const [focus, setFocus] = useState<{ key: string; id: string }>();
  const setSelected = useSetAtom(setSelectedDrawingIdsAtom);
  const tree = useMemo(() => buildDrawingObjectTree(drawings, folders), [drawings, folders]);
  const groups = useMemo(() => flatten(tree).filter(node => node.kind === "group"), [tree]);
  const active = groups.find(group => focus?.key === key && group.id === focus.id
    && group.drawings.length === selected.size && group.drawings.every(d => selected.has(d.id)));
  const fresh = () => treeLayers(buildDrawingObjectTree(drawings, folders));
  const commit = useLayerHistory(drawings, folders, write);
  const members = drawings.filter(d => selected.has(d.id));
  const canGroup = !!active || (members.length > 0 && members.every(d => d.group?.id === members[0].group?.id)
    && (members.length === 1 || canGroupDrawingsBySyncMode(members)));
  function selectGroup(id?: string) {
    setFocus(id ? { key, id } : undefined);
    if (id) setSelected(groups.find(group => group.id === id)?.drawings.map(d => d.id) ?? []);
  }
  function groupSelected(id = active?.id) {
    if (!id && !canGroup) return;
    const result = wrapSelection(fresh(), selected, id);
    if (!result) return;
    commit(result.change, "Group Objects");
    setFocus({ key, id: result.id });
  }
  function ungroupSelected() {
    const ids = active ? [active.id] : [...new Set(members.map(d => d.group?.id))];
    const layers = fresh();
    for (const id of ids) if (id) editFolder(layers, id, "unwrap");
    commit(serializeLayers(layers), "Ungroup Objects");
    setFocus(undefined);
  }
  function move(id: string, drop: Drop) {
    commit(moveLayer(fresh(), id, drop), "Reorder Objects");
  }
  async function cut(id?: string) {
    try {
      await drawingClipboard.copy(members);
      if (store.get(drawingsAtom) !== drawings) return;
      if (id) commit(editFolder(fresh(), id, "remove"), "Cut Group", members);
      else bulk.remove({ kind: "selected" });
    } catch {
      // Keep the originals if the system clipboard refused the write.
    }
  }
  function apply(items: readonly Drawing[], patch: DrawingBulkPatch) {
    const changes = buildDrawingBulkPatchChanges(items, patch);
    if (changes.length) drawingCommandManager.execute(new BatchPropertyChangeCommand(update, changes, "Edit Group", batch));
  }
  function toggle(items: readonly Drawing[], field: "visible" | "locked") {
    const value = field === "visible" ? items.every(d => d.visible === false) : !items.every(d => d.locked);
    apply(items, { [field]: value });
  }
  return {
    settings: groups.find(group => group.id === settings), setSettings, cut, toggle, apply,
    tree, groups, active, selectGroup, canGroup, groupSelected, ungroupSelected, move,
    remove(groupId: string) {
      const group = groups.find(node => node.id === groupId);
      if (group) commit(editFolder(fresh(), groupId, "remove"), "Remove Group", group.drawings);
    },
    rename(id: string, name: string) { commit(editFolder(fresh(), id, "rename", name), "Rename Group"); },
    canMove(id: string, direction: "up" | "down") { return !!neighbor(treeLayers(tree), id, direction); },
    step(id: string, direction: "up" | "down") {
      const drop = neighbor(treeLayers(tree), id, direction);
      if (drop) move(id, drop);
    },
  };
}

export function useTreeRemoval() {
  const add = useSetAtom(addDrawingAtom);
  const remove = useSetAtom(removeDrawingAtom);
  const select = useSetAtom(setSelectedDrawingIdsAtom);
  return (items: Drawing[]) => {
    if (!items.length) return;
    drawingCommandManager.execute({
      label: "Remove Drawings",
      execute() { items.forEach(d => remove(d.id)); select([]); },
      undo() { items.forEach(d => add(d)); select(items.map(d => d.id)); },
    });
  };
}
