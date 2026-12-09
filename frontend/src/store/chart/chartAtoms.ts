"use client";

import { atom } from "jotai";
import type {
  Candle,
  CustomIndicatorScript,
  Drawing,
  DrawingSyncMode,
  DrawingTemplate,
  DrawingTool,
  IndicatorConfig,
  Timeframe,
} from "@/types";
import { DEFAULT_PINE_SOURCE } from "@/services/pineRuntimeTypes";
import {
  EMPTY_DRAWING_TOOL_PREFERENCES,
  type DrawingToolPreferences,
} from "@/components/chart/drawing/settings/drawingToolPreferences";
import {
  EXCHANGE_TIME_ZONE_ID,
  type ChartTimeZoneId,
} from "@/components/chart/chartTimeNavigation";
import {
  DEFAULT_DRAWING_CHART_ID,
  DEFAULT_DRAWING_LAYOUT_ID,
  DEFAULT_DRAWING_SYNC_MODE,
} from "@/components/chart/drawing/persistence/drawingSyncScope";
import { resolveInitialChartTimeframe } from "@/store/chart/timeframePersistence";

/**
 * The primitive (declaration-only) state layer of the chart workspace.
 *
 * This module holds *nothing but atom declarations*: no persistence, no backend
 * sync, no actions, and no dependency on any other chart-store helper. That
 * property is what makes the write layer in `chartStore.ts` splittable later —
 * a domain action group can move out and still import exactly the state it
 * needs from here.
 *
 * Rule for future work: never add an effectful atom to this file. If it reads
 * localStorage, calls an API, or composes several atoms into a mutation, it
 * belongs in a domain module (`chartStore.ts` today, `store/chart/<domain>.ts`
 * as those get carved out).
 *
 * `activeIndicatorsAtom` deliberately stays in `chartStore.ts`: it is a derived
 * atom that needs that module's chart-scope helper, and moving it here would
 * have forced an indirection that changes its value on the first render.
 */

// The backend MT5 catalog selects the first symbol after /api/v1/mt5/symbols loads.
const DEFAULT_SYMBOL = "";

export const symbolAtom = atom<string>(DEFAULT_SYMBOL);
/**
 * Starts on the timeframe the user last selected instead of a hardcoded value,
 * so reloading keeps a deliberately chosen chart such as the daily view. The
 * storage read lives in `timeframePersistence` because this module is
 * declaration-only and must not touch localStorage itself.
 */
export const timeframeAtom = atom<Timeframe>(resolveInitialChartTimeframe());
export const chartTimeZoneAtom = atom<ChartTimeZoneId>(EXCHANGE_TIME_ZONE_ID);
/** Resolved IANA zone used by chart labels and every notification channel. */
export const resolvedChartTimeZoneAtom = atom<string>("UTC");
export const candlesAtom = atom<Candle[]>([]);
export const loadingAtom = atom<boolean>(false);
export const drawingsAtom = atom<Drawing[]>([]);
export const drawingLayoutIdAtom = atom<string>(DEFAULT_DRAWING_LAYOUT_ID);
export const drawingChartIdAtom = atom<string>(DEFAULT_DRAWING_CHART_ID);
export const newDrawingSyncModeAtom = atom<DrawingSyncMode>(DEFAULT_DRAWING_SYNC_MODE);
export const drawingTemplatesAtom = atom<DrawingTemplate[]>([]);
export const indicatorsAtom = atom<IndicatorConfig[]>([]);
export const pineScriptsAtom = atom<CustomIndicatorScript[]>([]);
export const pineEditorScriptIdAtom = atom<string | null>(null);
export const pineEditorTitleAtom = atom<string>("Untitled script");
export const pineEditorSourceAtom = atom<string>(DEFAULT_PINE_SOURCE);
export const activeToolAtom = atom<DrawingTool>("crosshair");
export const drawColorAtom = atom<string>("#2962ff");
export const drawingToolPreferencesAtom = atom<DrawingToolPreferences>(
  EMPTY_DRAWING_TOOL_PREFERENCES,
);
export const keepDrawingModeAtom = atom((get) =>
  get(drawingToolPreferencesAtom).keepDrawing,
);
export const selectedDrawingIdAtom = atom<string | null>(null);
export const selectedDrawingIdsAtom = atom<Set<string>>(new Set<string>());
export const editingIndicatorIdAtom = atom<string | null>(null);
export const crosshairAtom = atom<{
  time: number;
  candle: Candle | null;
} | null>(null);
