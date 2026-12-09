"use client";

/**
 * Write paths for the floating drawing toolbar: the single-object patch, the
 * four bulk colour / fill writes with their undo labels, the template actions,
 * clipboard copy, z-order, visibility, lock and remove.
 *
 * Every callback body below is moved verbatim from DrawingSettingsToolbar.tsx.
 * The undo labels, the "one ClipboardManager per copy" semantics and the
 * evaluation order are behaviour, not style: keep them intact.
 */
import { useSetAtom } from "jotai";
import { type Drawing } from "@/types";
import type { DrawingTemplate } from "@/types/drawing";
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
import { getDrawingSettingsSchema } from "../settings/drawingSettingsSchema";
import { ClipboardManager } from "../history/ClipboardManager";
import type { useDrawingBulkActions } from "../bulk/useDrawingBulkActions";
import type { DrawingToolbarTarget } from "./drawingToolbarSelection";

type DrawingBulkActions = ReturnType<typeof useDrawingBulkActions>;

export interface DrawingToolbarActionsInput {
  /** Resolved selection; null when the toolbar renders nothing. */
  target: DrawingToolbarTarget | null;
  /** The toolbar's single bulk-action instance, owned by the composing root. */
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

/**
 * Returns the toolbar's write callbacks. The composing root calls this before
 * its early return, so `target` may be null: a callback then does nothing,
 * which is the same as its button being absent from the rendered toolbar.
 */
export function useDrawingToolbarActions({
  target,
  bulk,
}: DrawingToolbarActionsInput): DrawingToolbarActions {
  const updateDrawing = useSetAtom(updateDrawingAtom);
  const duplicateDrawing = useSetAtom(duplicateDrawingAtom);
  const setBringToFront = useSetAtom(bringToFrontAtom);
  const setSendToBack = useSetAtom(sendToBackAtom);
  const setBringForward = useSetAtom(bringForwardAtom);
  const setSendBackward = useSetAtom(sendBackwardAtom);
  const saveTemplate = useSetAtom(saveTemplateAtom);
  const applyTemplate = useSetAtom(applyTemplateAtom);
  const deleteTemplate = useSetAtom(deleteTemplateAtom);

  const patch = (p: Partial<Drawing>) => {
    if (!target) return;
    updateDrawing({ id: target.drawing.id, patch: p });
  };

  const applyPrimaryColor = (color: string) => {
    if (!target) return;
    const { actionScope, actionTargets } = target;
    bulk.applyPatch(
      actionScope,
      (item) => {
        const settings = getDrawingSettingsSchema(item.tool);
        if (settings.profile === "text") return { color, textColor: color };
        // User reference: changing the line color leaves the text color intact.
        return settings.hasFeature("text") && !item.textColor
          ? { color, textColor: item.color }
          : { color };
      },
      actionTargets.length > 1 ? "Change Drawing Colors" : "Change Drawing Color",
    );
  };
  const applyTextColor = (color: string) => {
    if (!target) return;
    bulk.applyPatch(
      target.actionScope,
      () => ({ textColor: color }),
      "Change Drawing Text Color",
    );
  };
  const applyFillColor = (color: string | null) => {
    if (!target) return;
    const { actionScope, fillTargets } = target;
    bulk.applyPatch(
      actionScope,
      (item) => getDrawingSettingsSchema(item.tool).hasFeature("fill")
        ? { fillColor: color ?? undefined }
        : null,
      fillTargets.length > 1 ? "Change Fill Colors" : "Change Fill Color",
    );
  };
  const applyFillOpacity = (opacity: number) => {
    if (!target) return;
    const { actionScope, fillTargets } = target;
    bulk.applyPatch(
      actionScope,
      (item) => getDrawingSettingsSchema(item.tool).hasFeature("fill")
        ? { opacity }
        : null,
      fillTargets.length > 1 ? "Change Fill Opacities" : "Change Fill Opacity",
    );
  };

  const applyTemplateToSelection = (template: DrawingTemplate) => {
    if (!target) return;
    applyTemplate({ id: target.drawing.id, template });
  };
  const saveTemplateForSelection = (name: string) => {
    if (!target) return;
    saveTemplate({ id: target.drawing.id, name });
  };
  const deleteTemplateFromFamily = (template: DrawingTemplate) => {
    deleteTemplate({ name: template.name, family: template.family });
  };

  const copy = () => {
    if (!target) return;
    // One ClipboardManager per click: its buffer is instance state.
    new ClipboardManager().copy([target.drawing]);
  };
  const duplicate = () => {
    if (!target) return;
    duplicateDrawing(target.drawing.id);
  };
  const bringToFront = () => {
    if (!target) return;
    setBringToFront(target.drawing.id);
  };
  const sendToBack = () => {
    if (!target) return;
    setSendToBack(target.drawing.id);
  };
  const bringForward = () => {
    if (!target) return;
    setBringForward(target.drawing.id);
  };
  const sendBackward = () => {
    if (!target) return;
    setSendBackward(target.drawing.id);
  };
  const toggleVisibility = () => {
    if (!target) return;
    bulk.toggleVisibility(target.actionScope);
  };
  const toggleLock = () => {
    if (!target) return;
    bulk.toggleLock(target.actionScope);
  };
  const remove = () => {
    if (!target) return;
    bulk.remove(target.actionScope);
  };

  return {
    patch,
    applyPrimaryColor,
    applyTextColor,
    applyFillColor,
    applyFillOpacity,
    applyTemplate: applyTemplateToSelection,
    saveTemplate: saveTemplateForSelection,
    deleteTemplate: deleteTemplateFromFamily,
    copy,
    duplicate,
    bringToFront,
    sendToBack,
    bringForward,
    sendBackward,
    toggleVisibility,
    toggleLock,
    remove,
  };
}
