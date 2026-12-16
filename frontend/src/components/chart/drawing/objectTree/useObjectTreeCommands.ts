"use client";

import { useSetAtom } from "jotai";
import { batchUpdateDrawingsAtom } from "@/store/chartStore";
import { drawingCommandManager, BatchPropertyChangeCommand, PropertyChangeCommand } from "../history/CommandManager";
import type { Drawing, DrawingSyncMode } from "@/types";
import {
  drawingSyncBinding,
} from "../persistence/drawingSyncScope";
import {
  normalizeDrawingObjectName,
} from "./drawingObjectTree";
import type { RenameTarget } from "./objectTreeTypes";

interface ObjectTreeCommandsInput {
  drawings: readonly Drawing[];
  updateDrawing: (arg: { id: string; patch: Partial<Drawing> }) => void;
  symbol: string;
  layoutId: string;
  chartId: string;
  renameFolder: (id: string, name: string) => void;
}

export function useObjectTreeCommands({
  drawings,
  updateDrawing,
  symbol,
  layoutId,
  chartId,
  renameFolder,
}: ObjectTreeCommandsInput) {
  const batchUpdate = useSetAtom(batchUpdateDrawingsAtom);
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
      batchUpdate,
    ));
  };

  const setSyncMode = (members: readonly Drawing[], mode: DrawingSyncMode) => {
    const targets = members;
    const context = { symbol, layoutId, chartId };
    executeBatch(
      targets,
      () => ({ sync: drawingSyncBinding(mode, context) }),
      (drawing) => ({ sync: drawing.sync }),
      "Change Drawing Sync",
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
      renameFolder(rename.id, value);
    }
    setRename(null);
  };

  return { setSyncMode, commitRename };
}
