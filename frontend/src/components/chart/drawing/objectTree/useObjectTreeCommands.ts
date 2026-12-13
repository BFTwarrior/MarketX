"use client";

import { drawingCommandManager, BatchPropertyChangeCommand, PropertyChangeCommand } from "../history/CommandManager";
import type { Drawing, DrawingSyncMode } from "@/types";
import type { Translate } from "@/i18n/localization";
import {
  canGroupDrawingsBySyncMode,
  drawingSyncBinding,
} from "../persistence/drawingSyncScope";
import {
  createDrawingGroup,
  normalizeDrawingObjectName,
  reorderDrawingObjectTree,
  reorderDrawingObjectTreeTo,
} from "./drawingObjectTree";
import type { RenameTarget } from "./objectTreeTypes";

interface ObjectTreeCommandsInput {
  drawings: readonly Drawing[];
  selected: ReadonlySet<string>;
  updateDrawing: (arg: { id: string; patch: Partial<Drawing> }) => void;
  symbol: string;
  layoutId: string;
  chartId: string;
  translate: Translate;
}

export function useObjectTreeCommands({
  drawings,
  selected,
  updateDrawing,
  symbol,
  layoutId,
  chartId,
  translate,
}: ObjectTreeCommandsInput) {
  const executeBatch = (
    targets: readonly Drawing[],
    patch: (drawing: Drawing) => Partial<Drawing>,
    oldPatch: (drawing: Drawing) => Partial<Drawing>,
    label: string,
  ) => {
    if (targets.length === 0) return;
    drawingCommandManager.execute(new BatchPropertyChangeCommand(
      updateDrawing,
      targets.map((drawing) => ({
        id: drawing.id,
        newProps: patch(drawing),
        oldProps: oldPatch(drawing),
      })),
      label,
    ));
  };

  const groupSelected = () => {
    const members = drawings.filter((drawing) => selected.has(drawing.id));
    if (!canGroupDrawingsBySyncMode(members)) return;
    const group = createDrawingGroup(drawings, translate("objectTree.defaultGroupName"));
    executeBatch(members, () => ({ group }), (drawing) => ({ group: drawing.group }), "Group Objects");
  };

  const ungroupSelected = () => {
    const members = drawings.filter((drawing) => selected.has(drawing.id) && drawing.group);
    executeBatch(members, () => ({ group: undefined }), (drawing) => ({ group: drawing.group }), "Ungroup Objects");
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

  const moveNodeTo = (nodeId: string, targetId: string) => {
    const zIndices = reorderDrawingObjectTreeTo(drawings, nodeId, targetId);
    const targets = drawings.filter((drawing) => zIndices.has(drawing.id));
    executeBatch(
      targets,
      (drawing) => ({ zIndex: zIndices.get(drawing.id) }),
      (drawing) => ({ zIndex: drawing.zIndex }),
      "Reorder Objects",
    );
  };

  const commitRename = (
    rename: RenameTarget | null,
    setRename: (target: RenameTarget | null) => void,
  ) => {
    if (!rename) return;
    const value = normalizeDrawingObjectName(rename.value);
    if (rename.kind === "drawing") {
      const drawing = drawings.find((item) => item.id === rename.id);
      if (drawing && value !== drawing.name) {
        drawingCommandManager.execute(new PropertyChangeCommand(
          updateDrawing,
          drawing.id,
          { name: value },
          { name: drawing.name },
        ));
      }
    } else if (value) {
      const members = drawings.filter((item) => item.group?.id === rename.id);
      executeBatch(
        members,
        () => ({ group: { id: rename.id, name: value } }),
        (drawing) => ({ group: drawing.group }),
        "Rename Group",
      );
    }
    setRename(null);
  };

  return { groupSelected, ungroupSelected, setSyncMode, moveNode, moveNodeTo, commitRename };
}
