import { useState } from "react";
import { Check, FolderPlus, Pencil, Settings2, Eye, EyeOff, Lock, LockOpen, Trash2 } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import { DrawingContextMenu, type DrawingMenuState } from "../../DrawingContextMenu";
import { drawingSyncMode, DRAWING_SYNC_MODE_OPTIONS } from "../persistence/drawingSyncScope";
import type { DrawingObjectRowsProps } from "./DrawingObjectRows";
import type { TransferMode } from "./chartDrawingTransfer";
import { nodesDrawings } from "./drawingObjectTree";
import type { RenameTarget } from "./objectTreeTypes";
import { drawingClipboard } from "../history/ClipboardManager";
import { MenuAction } from "./ObjectTreeControls";

export function TreeContextMenu({ state, props, close }: {
  state: DrawingMenuState & { group?: string };
  props: DrawingObjectRowsProps;
  close: () => void;
}) {
  const { t, language, drawingSyncModeText } = useI18n();
  const [transfer, setTransfer] = useState<TransferMode>();
  const { targets, transferSelected, paste, copySelected, canUngroup } = props.actions;
  const canCopy = !!navigator.clipboard?.writeText && !!props.selected.size;
  const zh = language === "zh";
  const folder = props.layers.groups.find(group => group.id === state.group);
  const drawing = nodesDrawings(props.tree).find(item => item.id === state.id);
  if (state.group ? !folder : !drawing) return null;
  const members = folder ? folder.drawings : [drawing!];
  const rename: RenameTarget = folder
    ? { kind: "group", id: folder.id, value: folder.name }
    : { kind: "drawing", id: state.id, value: drawing?.name ?? "" };
  const mode = drawing && members.every(d => drawingSyncMode(d) === drawingSyncMode(drawing)) ? drawingSyncMode(drawing) : undefined;
  const syncNames = { "chart-only": "没有同步", "layout-symbol": "同步到所有图表", global: "全局同步" };
  const locked = !!members.length && members.every(d => d.locked);
  const hidden = !!members.length && members.every(d => d.visible === false);
  const run = (action: () => void) => { close(); action(); };
  if (transfer) return (
    <DrawingContextMenu state={state} onClose={close} folder={transfer}>
      {transfer === "copy" && <MenuAction label={t("drawingToolbar.copy")} disabled={!canCopy} onClick={() => run(copySelected)} />}
      {targets.map(target => <MenuAction key={target.id} label={target.label} disabled={target.disabled}
        onClick={() => run(() => transferSelected(transfer, target.id))} />)}
    </DrawingContextMenu>
  );
  return (
    <DrawingContextMenu state={state} onClose={close} folder={folder?.id}>
      <MenuAction icon={<FolderPlus />} label={zh ? "建立一组绘图" : t("objectTree.groupSelected")} disabled={!props.layers.canGroup}
        onClick={() => run(() => props.layers.groupSelected(state.group))} />
      <div className="my-1.5 border-t border-terminal-border" />
      <MenuAction shortcut="Ctrl + X" label={zh ? "剪切" : "Cut"} disabled={!canCopy} onClick={() => {
        void props.layers.cut(state.group);
        close();
      }} />
      <MenuAction shortcut="Ctrl + C" label={t("drawingToolbar.copy")} disabled={!canCopy && !targets.some(d => !d.disabled)}
        onClick={() => targets.length ? setTransfer("copy") : run(copySelected)} />
      <MenuAction shortcut="Ctrl + V" label={t("chartParity.paste")} disabled={!navigator.clipboard?.readText && !drawingClipboard.hasContent()} onClick={() => run(paste)} />
      {!!targets.length && <MenuAction label={zh ? "移动到图表" : "Move to chart"} disabled={!targets.some(d => !d.disabled)}
        onClick={() => setTransfer("move")} />}
      <MenuAction icon={<Pencil />} label={t("objectTree.rename")} onClick={() => run(() => props.setRename(rename))} />
      {!state.group && <MenuAction label={t("objectTree.moveUp")} disabled={!props.canMoveNode(rename.id, "up")} onClick={() => run(() => props.onMoveNode(rename.id, "up"))} />}
      {!state.group && <MenuAction label={t("objectTree.moveDown")} disabled={!props.canMoveNode(rename.id, "down")} onClick={() => run(() => props.onMoveNode(rename.id, "down"))} />}
      <div className="my-1.5 border-t border-terminal-border" />
      {DRAWING_SYNC_MODE_OPTIONS.map(option => (
        <MenuAction key={option.id} disabled={!members.length} icon={option.id === mode && <Check />}
          label={zh ? syncNames[option.id] : drawingSyncModeText(option.id, option).label}
          onClick={() => run(() => props.onSetSyncMode(members, option.id))} />
      ))}
      {state.group && <>
        <div className="my-1.5 border-t border-terminal-border" />
        <MenuAction icon={locked ? <Lock /> : <LockOpen />} label={t(locked ? "objectTree.unlock" : "objectTree.lock")} disabled={!members.length}
          onClick={() => run(() => props.layers.toggle(members, "locked"))} />
        <MenuAction icon={hidden ? <EyeOff /> : <Eye />} label={t(hidden ? "objectTree.show" : "objectTree.hide")} disabled={!members.length}
          onClick={() => run(() => props.layers.toggle(members, "visible"))} />
        <MenuAction icon={<Trash2 />} shortcut="Del" label={t("savedLayout.remove")} onClick={() => run(() => props.layers.remove(state.group!))} />
        {canUngroup && <MenuAction label={t("objectTree.ungroupSelected")} onClick={() => run(props.layers.ungroupSelected)} />}
        <div className="my-1.5 border-t border-terminal-border" />
        <MenuAction icon={<Settings2 />} label={t("chartMenu.settings")} disabled={!members.length}
          onClick={() => run(() => props.layers.setSettings(state.group))} />
      </>}
    </DrawingContextMenu>
  );
}
