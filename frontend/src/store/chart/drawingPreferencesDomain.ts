"use client";

import { atom } from "jotai";
import { type DrawingMagnetMode, type DrawingToolPreferences, pickDrawingToolDefaults } from "@/components/chart/drawing/settings/drawingToolPreferences";
import { localStore } from "@/services/storage";
import {
  activeToolAtom,
  drawColorAtom,
  drawingToolPreferencesAtom,
} from "@/store/chart/chartAtoms";
import {
  type AtomGet,
  type AtomSet,
  DRAWING_TOOL_PREFERENCES_KEY,
  queueChartSettings,
} from "@/store/chart/chartKernel";
import { type Drawing } from "@/types/drawing";
import {
  type DrawingTool,
  getDrawingToolManifestEntry,
} from "@/types/drawingToolManifest";
import {
  type EmojiPickerSelection,
  normalizeEmojiRecents,
  pushEmojiRecent,
} from "@/types/emojiCatalog";

function commitDrawingToolPreferences(
  get: AtomGet,
  set: AtomSet,
  preferences: DrawingToolPreferences,
): void {
  set(drawingToolPreferencesAtom, preferences);
  localStore.set(DRAWING_TOOL_PREFERENCES_KEY, preferences);
  queueChartSettings(get, set, { drawingToolPreferences: preferences });
}

export const setActiveToolAtom = atom(null, (_get, set, t: DrawingTool) => {
  set(activeToolAtom, t);
});

export const setDrawColorAtom = atom(null, (_get, set, c: string) => {
  set(drawColorAtom, c);
});

export const setKeepDrawingModeAtom = atom(null, (_get, set, enabled: boolean) => {
  const next = { ..._get(drawingToolPreferencesAtom), keepDrawing: enabled };
  commitDrawingToolPreferences(_get, set, next);
});

export const setDrawingMagnetEnabledAtom = atom(null, (_get, set, enabled: boolean) => {
  const next = { ..._get(drawingToolPreferencesAtom), magnetEnabled: enabled };
  commitDrawingToolPreferences(_get, set, next);
});

export const setDrawingMagnetModeAtom = atom(null, (_get, set, mode: DrawingMagnetMode) => {
  const next = {
    ..._get(drawingToolPreferencesAtom),
    magnetEnabled: true,
    magnetMode: mode,
  };
  commitDrawingToolPreferences(_get, set, next);
});

export const setDrawingSnapToIndicatorsAtom = atom(null, (_get, set, enabled: boolean) => {
  const next = {
    ..._get(drawingToolPreferencesAtom),
    snapToIndicators: enabled,
  };
  commitDrawingToolPreferences(_get, set, next);
});

export const selectEmojiPickerItemAtom = atom(
  null,
  (_get, set, requested: EmojiPickerSelection) => {
    const selection = normalizeEmojiRecents([requested])[0];
    if (!selection) return;
    const current = _get(drawingToolPreferencesAtom);
    const next: DrawingToolPreferences = {
      ...current,
      toolDefaults: {
        ...current.toolDefaults,
        emoji: {
          ...current.toolDefaults.emoji,
          text: selection.value,
        },
      },
      emojiSelection: selection,
      emojiRecents: pushEmojiRecent(current.emojiRecents, selection),
    };
    commitDrawingToolPreferences(_get, set, next);
  },
);

export const saveDrawingToolDefaultsAtom = atom(null, (_get, set, drawing: Drawing) => {
  const definition = getDrawingToolManifestEntry(drawing.tool);
  if (!definition.persistent) return;
  const current = _get(drawingToolPreferencesAtom);
  const next: DrawingToolPreferences = {
    ...current,
    toolDefaults: {
      ...current.toolDefaults,
      [drawing.tool]: pickDrawingToolDefaults(drawing),
    },
  };
  commitDrawingToolPreferences(_get, set, next);
});
