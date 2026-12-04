"use client";

import type { Getter, Setter } from "jotai";
import type { CustomIndicatorScript, IndicatorConfig } from "@/types";
import { localStore } from "@/services/storage";
import { userFacingErrorMessage } from "@/services/feedback/errorReporter";
import {
  backendPineScriptToLocal,
  getPineScript,
  savePineScriptRemote,
} from "@/services/api/resources/pineScriptsApi";
import {
  deleteIndicatorPreset,
  saveIndicatorPreset,
} from "@/services/api/resources/indicatorsApi";
import { createSettingsMutationQueue } from "@/services/api/settingsMutationQueue";
import type { DrawingSyncContext } from "@/components/chart/drawing/persistence/drawingSyncScope";
import type { IndicatorChartContext } from "@/components/chart/indicators/indicatorChartScope";
import { backendSessionAtom } from "../authStore";
import { logAtom } from "../uiStore";
import {
  drawingChartIdAtom,
  drawingLayoutIdAtom,
  indicatorsAtom,
  pineScriptsAtom,
  symbolAtom,
} from "./chartAtoms";

/**
 * Shared plumbing for the chart store's domain modules.
 *
 * Everything here is *domain-neutral*: message formatting, the two chart-scope
 * contexts, and the Pine-script persistence primitives. Keeping them in one
 * place is what lets the drawing, indicator and workspace domains be carved out
 * of `chartStore.ts` without importing each other.
 *
 * Rule for future work: this module must not import `chartStore.ts` (that would
 * recreate the cycle the split exists to remove), and it must not gain atoms —
 * atoms belong in `chartAtoms.ts`.
 */

export type AtomGet = Getter;
export type AtomSet = Setter;

/** localStorage keys shared by the persistence helpers. */
export const PINE_SCRIPTS_KEY = "pineScripts";
export const TEMPLATES_KEY = "drawingTemplates";
export const DRAWING_TOOL_PREFERENCES_KEY = "drawingToolPreferences";
export const DRAWING_SYNC_MODE_KEY = "drawingSyncMode";
export const DRAWING_SYNC_MODE_VERSION_KEY = "drawingSyncModeVersion";
export const CURRENT_SYMBOL_KEY = "currentChartSymbol";
export const CURRENT_SYMBOL_PENDING_KEY = "currentChartSymbolPending";
export const DRAWING_OUTBOX_KEY = "drawingSyncOutbox:v1";

/**
 * Prefix of the per-tab drawing outbox introduced to stop two tabs from
 * overwriting each other's unsent writes. The legacy single key above is kept
 * only so the migration can find and fold it in; nothing writes to it anymore.
 * The trailing colon keeps the legacy key out of this prefix.
 */
export const DRAWING_OUTBOX_TAB_PREFIX = "drawingSyncOutbox:v2:";

/** Per-symbol storage key for the persisted drawing registry. */
export function drawingsKey(symbol: string) {
  return `drawings:${symbol}`;
}

/**
 * Prefix of every persisted drawing registry. Used to recognise registry
 * changes coming from another tab, and to derive the symbol they belong to.
 */
export const DRAWINGS_KEY_PREFIX = "drawings:";

export function apiMessage(error: unknown): string {
  return userFacingErrorMessage(error, "unknown error");
}

/** The drawing scope (symbol + layout + chart) the current view belongs to. */
export function syncContext(
  get: AtomGet,
  symbol = get(symbolAtom),
): DrawingSyncContext {
  return {
    symbol,
    layoutId: get(drawingLayoutIdAtom),
    chartId: get(drawingChartIdAtom),
  };
}

/** The chart scope used to project the indicator registry onto this pane. */
export function indicatorContext(get: AtomGet): IndicatorChartContext {
  return {
    layoutId: get(drawingLayoutIdAtom),
    chartId: get(drawingChartIdAtom),
  };
}

// ---- Pine script persistence -------------------------------------------------

export function commitPineScripts(set: AtomSet, scripts: CustomIndicatorScript[]) {
  set(pineScriptsAtom, scripts);
  localStore.set(PINE_SCRIPTS_KEY, scripts);
}

export function upsertPineScriptLocal(
  get: AtomGet,
  set: AtomSet,
  script: CustomIndicatorScript,
) {
  const current = get(pineScriptsAtom);
  const next = current.some((item) => item.id === script.id)
    ? current.map((item) => (item.id === script.id ? script : item))
    : [script, ...current];
  commitPineScripts(set, next);
}

/**
 * Returns the script with its source, fetching it from the backend when the
 * local cache only holds metadata (list endpoints omit the source body).
 */
export async function fetchFullPineScript(
  get: AtomGet,
  set: AtomSet,
  id: string,
): Promise<CustomIndicatorScript | null> {
  const current = get(pineScriptsAtom).find((item) => item.id === id);
  if (current?.sourceCode) return current;
  if (!get(backendSessionAtom)) return current ?? null;
  try {
    const row = await getPineScript(id);
    const script = backendPineScriptToLocal(row);
    upsertPineScriptLocal(get, set, script);
    return script;
  } catch (error) {
    set(logAtom, "error", `Pine script load failed: ${apiMessage(error)}`);
    return current ?? null;
  }
}

export async function syncPineScriptSave(
  get: AtomGet,
  set: AtomSet,
  script: CustomIndicatorScript,
) {
  if (!get(backendSessionAtom)) return;
  try {
    const saved = backendPineScriptToLocal(await savePineScriptRemote(script));
    upsertPineScriptLocal(get, set, saved);
  } catch (error) {
    set(logAtom, "error", `Pine script sync failed: ${apiMessage(error)}`);
  }
}

// ---- Indicator preset sync queue --------------------------------------------

const pendingIndicatorUpserts = new Map<string, IndicatorConfig>();
const pendingIndicatorDeletes = new Set<string>();
let indicatorSyncTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleIndicatorSync(get: AtomGet, set: AtomSet) {
  if (!get(backendSessionAtom)) return;
  if (indicatorSyncTimer) clearTimeout(indicatorSyncTimer);
  indicatorSyncTimer = setTimeout(() => {
    indicatorSyncTimer = null;
    const upserts = [...pendingIndicatorUpserts.values()];
    const deletes = [...pendingIndicatorDeletes.values()];
    if (!upserts.length && !deletes.length) return;
    pendingIndicatorUpserts.clear();
    pendingIndicatorDeletes.clear();
    const positions = new Map(
      get(indicatorsAtom).map((indicator, index) => [indicator.id, index]),
    );
    void (async () => {
      for (const id of deletes) {
        await deleteIndicatorPreset(id);
      }
      for (const indicator of upserts) {
        await saveIndicatorPreset(indicator, positions.get(indicator.id) ?? 0);
      }
    })().catch((error) => {
      for (const indicator of upserts) pendingIndicatorUpserts.set(indicator.id, indicator);
      for (const id of deletes) pendingIndicatorDeletes.add(id);
      set(logAtom, "error", `Indicator sync failed: ${apiMessage(error)}`);
    });
  }, 600);
}

export function queueIndicatorUpsert(
  get: AtomGet,
  set: AtomSet,
  indicator: IndicatorConfig,
) {
  if (!get(backendSessionAtom)) return;
  pendingIndicatorDeletes.delete(indicator.id);
  pendingIndicatorUpserts.set(indicator.id, indicator);
  scheduleIndicatorSync(get, set);
}

export function queueIndicatorDelete(get: AtomGet, set: AtomSet, id: string) {
  if (!get(backendSessionAtom)) return;
  pendingIndicatorUpserts.delete(id);
  pendingIndicatorDeletes.add(id);
  scheduleIndicatorSync(get, set);
}

/**
 * Writes the registry, persists it locally, and queues a backend upsert per
 * preset when a session exists.
 */
export function commitIndicators(
  get: AtomGet,
  set: AtomSet,
  indicators: IndicatorConfig[],
) {
  set(indicatorsAtom, indicators);
  localStore.set("indicators", indicators);
  if (!get(backendSessionAtom)) return;
  indicators.forEach((indicator) => queueIndicatorUpsert(get, set, indicator));
}

/**
 * Drops every queued preset mutation. The workspace reset owns this: it clears
 * the local registry first, so any in-flight upsert would resurrect deleted
 * presets on the backend.
 */
export function clearIndicatorSyncQueue() {
  if (indicatorSyncTimer) {
    clearTimeout(indicatorSyncTimer);
    indicatorSyncTimer = null;
  }
  pendingIndicatorUpserts.clear();
  pendingIndicatorDeletes.clear();
}


// ---- Chart settings sync -----------------------------------------------------

const chartSettingsSync = createSettingsMutationQueue("chart");

/**
 * Queues a chart-settings patch for the backend. Shared because both the
 * workspace layer (layout persistence) and the drawing layer (tool preferences)
 * write settings.
 */
export function queueChartSettings(
  get: AtomGet,
  set: AtomSet,
  patch: Record<string, unknown>,
): void {
  if (!get(backendSessionAtom)) return;
  chartSettingsSync.enqueue(patch, (error) => {
    set(logAtom, "error", `Chart settings sync failed: ${apiMessage(error)}`);
  });
}

/** Waits for the single chart-settings queue to drain (used before reload). */
export function flushChartSettingsSync(): Promise<void> {
  return chartSettingsSync.flush();
}

/** Drops queued patches. The workspace reset owns this. */
export function cancelPendingChartSettingsSync(): void {
  chartSettingsSync.cancelPending();
}
