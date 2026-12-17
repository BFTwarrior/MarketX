import type { Drawing } from "@/types";
import type { DrawingTemplate } from "@/types/drawing";
import type { DrawingToolbarActions, DrawingToolbarActionsInput } from "./useDrawingToolbarActions";
import { getDrawingSettingsSchema } from "../settings/drawingSettingsSchema";
import { reportFrontendError } from "@/services/feedback/errorReporter";
import { drawingClipboard } from "../history/ClipboardManager";

interface ToolbarActionCommands {
  updateDrawing: (input: { id: string; patch: Partial<Drawing> }) => void;
  duplicateDrawing: (id: string) => void;
  setBringToFront: (id: string) => void;
  setSendToBack: (id: string) => void;
  setBringForward: (id: string) => void;
  setSendBackward: (id: string) => void;
  saveTemplate: (input: { id: string; name: string }) => void;
  applyTemplate: (input: { id: string; template: DrawingTemplate }) => void;
  deleteTemplate: (input: Pick<DrawingTemplate, "name" | "family">) => void;
}

function createColorActions(
  target: DrawingToolbarActionsInput["target"],
  bulk: DrawingToolbarActionsInput["bulk"],
) {
  const applyPrimaryColor = (color: string) => {
    if (!target) return;
    const { actionScope, actionTargets } = target;
    bulk.applyPatch(
      actionScope,
      (item) => {
        const settings = getDrawingSettingsSchema(item.tool);
        if (settings.profile === "text") return { color, textColor: color };
        return settings.hasFeature("text") && !item.textColor
          ? { color, textColor: item.color }
          : { color };
      },
      actionTargets.length > 1 ? "Change Drawing Colors" : "Change Drawing Color",
    );
  };
  const applyTextColor = (color: string) => {
    if (!target) return;
    bulk.applyPatch(target.actionScope, () => ({ textColor: color }), "Change Drawing Text Color");
  };
  const applyFillColor = (color: string | null) => {
    if (!target) return;
    bulk.applyPatch(
      target.actionScope,
      (item) => getDrawingSettingsSchema(item.tool).hasFeature("fill")
        ? { fillColor: color ?? undefined }
        : null,
      target.fillTargets.length > 1 ? "Change Fill Colors" : "Change Fill Color",
    );
  };
  const applyFillOpacity = (opacity: number) => {
    if (!target) return;
    bulk.applyPatch(
      target.actionScope,
      (item) => getDrawingSettingsSchema(item.tool).hasFeature("fill") ? { opacity } : null,
      target.fillTargets.length > 1 ? "Change Fill Opacities" : "Change Fill Opacity",
    );
  };
  return { applyPrimaryColor, applyTextColor, applyFillColor, applyFillOpacity };
}

function createTemplateActions(
  target: DrawingToolbarActionsInput["target"],
  commands: ToolbarActionCommands,
) {
  return {
    applyTemplate: (template: DrawingTemplate) => {
      if (target) commands.applyTemplate({ id: target.drawing.id, template });
    },
    saveTemplate: (name: string) => {
      if (target) commands.saveTemplate({ id: target.drawing.id, name });
    },
    deleteTemplate: (template: DrawingTemplate) => {
      commands.deleteTemplate({ name: template.name, family: template.family });
    },
  };
}

function createDrawingActions(
  target: DrawingToolbarActionsInput["target"],
  bulk: DrawingToolbarActionsInput["bulk"],
  commands: ToolbarActionCommands,
  copyFailedTitle: () => string,
) {
  return {
    patch: (patch: Partial<Drawing>) => {
      if (target) commands.updateDrawing({ id: target.drawing.id, patch });
    },
    copy: () => {
      if (!target) return;
      void drawingClipboard.copy([target.drawing]).catch((error) => {
        reportFrontendError(error, { title: copyFailedTitle(), logPrefix: "Drawing copy" });
      });
    },
    duplicate: () => {
      if (target) commands.duplicateDrawing(target.drawing.id);
    },
    bringToFront: () => {
      if (target) commands.setBringToFront(target.drawing.id);
    },
    sendToBack: () => {
      if (target) commands.setSendToBack(target.drawing.id);
    },
    bringForward: () => {
      if (target) commands.setBringForward(target.drawing.id);
    },
    sendBackward: () => {
      if (target) commands.setSendBackward(target.drawing.id);
    },
    toggleVisibility: () => {
      if (target) bulk.toggleVisibility(target.actionScope);
    },
    toggleLock: () => {
      if (target) bulk.toggleLock(target.actionScope);
    },
    remove: () => {
      if (target) bulk.remove(target.actionScope);
    },
  };
}

export function createDrawingToolbarWriteActions(
  input: DrawingToolbarActionsInput,
  commands: ToolbarActionCommands,
  copyFailedTitle: () => string,
): DrawingToolbarActions {
  return {
    ...createColorActions(input.target, input.bulk),
    ...createTemplateActions(input.target, commands),
    ...createDrawingActions(input.target, input.bulk, commands, copyFailedTitle),
  };
}
