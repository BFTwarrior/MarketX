"use client";

import { useI18n } from "@/hooks/useI18n";
import { useSetAtom } from "jotai";
import {
  updateDrawingAtom,
  duplicateDrawingAtom,
  bringToFrontAtom,
  sendToBackAtom,
  bringForwardAtom,
  sendBackwardAtom,
  saveTemplateAtom,
  applyTemplateAtom,
  deleteTemplateAtom,
} from "@/store/chartStore";
import type { useDrawingBulkActions } from "../bulk/useDrawingBulkActions";
import type { DrawingTemplate } from "@/types/drawing";
import type { Drawing } from "@/types";
import { createDrawingToolbarWriteActions } from "./drawingToolbarWriteActions";
import type { DrawingToolbarTarget } from "./drawingToolbarSelection";

type DrawingBulkActions = ReturnType<typeof useDrawingBulkActions>;

export interface DrawingToolbarActionsInput {
  target: DrawingToolbarTarget | null;
  bulk: DrawingBulkActions;
}

export interface DrawingToolbarActions {
  patch: (patch: Partial<Drawing>) => void;
  applyPrimaryColor: (color: string) => void;
  applyTextColor: (color: string) => void;
  applyFillColor: (color: string | null) => void;
  applyFillOpacity: (opacity: number) => void;
  applyTemplate: (template: DrawingTemplate) => void;
  saveTemplate: (name: string) => void;
  deleteTemplate: (template: DrawingTemplate) => void;
  copy: () => void;
  duplicate: () => void;
  bringToFront: () => void;
  sendToBack: () => void;
  bringForward: () => void;
  sendBackward: () => void;
  toggleVisibility: () => void;
  toggleLock: () => void;
  remove: () => void;
}

export function useDrawingToolbarActions(
  input: DrawingToolbarActionsInput,
): DrawingToolbarActions {
  const { t } = useI18n();
  const updateDrawing = useSetAtom(updateDrawingAtom);
  const duplicateDrawing = useSetAtom(duplicateDrawingAtom);
  const setBringToFront = useSetAtom(bringToFrontAtom);
  const setSendToBack = useSetAtom(sendToBackAtom);
  const setBringForward = useSetAtom(bringForwardAtom);
  const setSendBackward = useSetAtom(sendBackwardAtom);
  const saveTemplate = useSetAtom(saveTemplateAtom);
  const applyTemplate = useSetAtom(applyTemplateAtom);
  const deleteTemplate = useSetAtom(deleteTemplateAtom);
  const commands = {
    updateDrawing,
    duplicateDrawing,
    setBringToFront,
    setSendToBack,
    setBringForward,
    setSendBackward,
    saveTemplate,
    applyTemplate,
    deleteTemplate,
  };
  return createDrawingToolbarWriteActions(
    input,
    commands,
    () => t("chartParity.copyFailed"),
  );
}
