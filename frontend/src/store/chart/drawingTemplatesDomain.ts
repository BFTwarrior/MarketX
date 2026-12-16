"use client";

import { atom } from "jotai";
import {
  deleteDrawingTemplate,
  saveDrawingTemplate,
} from "@/services/api/resources/drawingsApi";
import { localStore } from "@/services/storage";
import { backendSessionAtom } from "@/store/authStore";
import { drawingTemplatesAtom, drawingsAtom } from "@/store/chart/chartAtoms";
import { apiMessage, TEMPLATES_KEY } from "@/store/chart/chartKernel";
import {
  backendTemplateToLocal,
  localTemplateToBackend,
} from "@/store/chart/drawingPersistence";
import {
  pickDrawingTemplateStyle,
} from "@/components/chart/drawing/settings/drawingSettingsSchema";
import { type DrawingTemplate, styleFamily } from "@/types/drawing";
import { logAtom } from "@/store/uiStore";

export const saveTemplateAtom = atom(
  null,
  (_get, set, arg: { id: string; name: string }) => {
    const d = _get(drawingsAtom).find((x) => x.id === arg.id);
    if (!d) return;
    const name = arg.name.trim();
    if (!name) return;
    const template: DrawingTemplate = {
      name,
      family: styleFamily(d.tool),
      color: d.color,
      ...pickDrawingTemplateStyle(d),
    };
    // Replace any existing template with the same name + family.
    const next = [
      ..._get(drawingTemplatesAtom).filter(
        (t) => !(t.name === name && t.family === template.family),
      ),
      template,
    ];
    set(drawingTemplatesAtom, next);
    localStore.set(TEMPLATES_KEY, next);
    if (_get(backendSessionAtom)) {
      void saveDrawingTemplate(localTemplateToBackend(template))
        .then((row) => {
          const saved = backendTemplateToLocal(row);
          const latest = _get(drawingTemplatesAtom);
          const updated = [
            ...latest.filter(
              (t) => !(t.name === saved.name && t.family === saved.family),
            ),
            saved,
          ];
          set(drawingTemplatesAtom, updated);
          localStore.set(TEMPLATES_KEY, updated);
        })
        .catch((error) => {
          set(logAtom, "error", `Template save failed: ${apiMessage(error)}`);
        });
    }
  },
);

export const deleteTemplateAtom = atom(
  null,
  (_get, set, arg: { name: string; family: DrawingTemplate["family"] }) => {
    const removed = _get(drawingTemplatesAtom).find(
      (t) => t.name === arg.name && t.family === arg.family,
    );
    const next = _get(drawingTemplatesAtom).filter(
      (t) => !(t.name === arg.name && t.family === arg.family),
    );
    set(drawingTemplatesAtom, next);
    localStore.set(TEMPLATES_KEY, next);
    if (_get(backendSessionAtom) && removed?.id) {
      void deleteDrawingTemplate(removed.id).catch((error) => {
        set(logAtom, "error", `Template delete failed: ${apiMessage(error)}`);
      });
    }
  },
);
