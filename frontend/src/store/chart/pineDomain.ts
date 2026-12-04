"use client";

import { atom } from "jotai";
import type { CustomIndicatorScript, IndicatorConfig } from "@/types";
import { uid } from "@/utils/id";
import { DEFAULT_PINE_SOURCE } from "@/services/pineRuntimeTypes";
import {
  indicatorConfigFromDefinition,
  loadIndicatorDefinition,
} from "@/services/indicatorDefinitions";
import type { IndicatorRuntimeDefinition } from "@/services/api/resources/indicatorRuntimeApi";
import {
  backendPineScriptToLocal,
  deletePineScriptRemote,
  updatePineScriptRemote,
} from "@/services/api/resources/pineScriptsApi";
import {
  bindIndicatorToChart,
  selectIndicatorsForChart,
} from "@/components/chart/indicators/indicatorChartScope";
import { backendSessionAtom } from "../authStore";
import { logAtom } from "../uiStore";
import {
  indicatorsAtom,
  pineEditorScriptIdAtom,
  pineEditorSourceAtom,
  pineEditorTitleAtom,
  pineScriptsAtom,
} from "./chartAtoms";
import {
  apiMessage,
  commitIndicators,
  commitPineScripts,
  fetchFullPineScript,
  indicatorContext,
  syncPineScriptSave,
  upsertPineScriptLocal,
  type AtomGet,
  type AtomSet,
} from "./chartKernel";

/**
 * The Pine-script domain: the editor buffer, saved scripts, and turning a script
 * into a chart indicator.
 *
 * Pine scripts and custom indicators are one concept here on purpose — saving a
 * script rewrites the indicators that were created from it. Keeping the two in a
 * single module is what stops them from importing each other.
 *
 * Note: this module must not import `chartStore.ts`. Where it needs the
 * active-pane indicator projection it derives it inline through the same two
 * helpers `activeIndicatorsAtom` uses, which keeps the dependency graph acyclic.
 */

/** The active-pane projection, derived inline to avoid importing chartStore. */
function activeIndicatorsFor(get: AtomGet): IndicatorConfig[] {
  return selectIndicatorsForChart(get(indicatorsAtom), indicatorContext(get));
}

async function sourceIndicatorDefinition(
  sourceCode: string,
  indicatorType?: string,
): Promise<IndicatorRuntimeDefinition> {
  try {
    return await loadIndicatorDefinition({ indicatorType, sourceCode });
  } catch {
    return {
      type: indicatorType || "source",
      name: "Untitled script",
      overlay: true,
      inputs: [],
      styles: [],
      requiresHistoryContext: false,
      sourceAvailable: true,
    };
  }
}

async function customIndicatorConfig(
  script: Pick<CustomIndicatorScript, "id" | "name" | "sourceCode">,
  id = uid("ind"),
): Promise<IndicatorConfig> {
  const definition = await sourceIndicatorDefinition(
    script.sourceCode,
    `script:${script.id}`,
  );
  return indicatorConfigFromDefinition(definition, id, {
    name: script.name.trim() || definition.name,
    scriptId: script.id,
    sourceCode: script.sourceCode,
  });
}

function persistIndicators(get: AtomGet, set: AtomSet, indicators: IndicatorConfig[]) {
  commitIndicators(get, set, indicators);
}

export const newPineScriptAtom = atom(null, (_get, set) => {
  set(pineEditorScriptIdAtom, null);
  set(pineEditorTitleAtom, "Untitled script");
  set(pineEditorSourceAtom, DEFAULT_PINE_SOURCE);
});

export const loadPineScriptAtom = atom(null, async (_get, set, id: string) => {
  const script = await fetchFullPineScript(_get, set, id);
  if (!script?.sourceCode) return;
  set(pineEditorScriptIdAtom, script.id);
  set(pineEditorTitleAtom, script.name);
  set(pineEditorSourceAtom, script.sourceCode);
});

export const savePineScriptAtom = atom(
  null,
  async (
    _get,
    set,
    arg: { id?: string | null; name: string; sourceCode: string },
  ) => {
    const definition = await sourceIndicatorDefinition(arg.sourceCode);
    const now = Date.now();
    const existing = arg.id
      ? _get(pineScriptsAtom).find((item) => item.id === arg.id)
      : undefined;
    const script: CustomIndicatorScript = {
      id: existing?.id ?? uid("pine"),
      name: arg.name.trim() || definition.name || "Untitled script",
      sourceCode: arg.sourceCode,
      favorite: existing?.favorite ?? false,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    const scripts = existing
      ? _get(pineScriptsAtom).map((item) =>
          item.id === script.id ? script : item,
        )
      : [script, ..._get(pineScriptsAtom)];
    commitPineScripts(set, scripts);
    await syncPineScriptSave(_get, set, script);

    set(pineEditorScriptIdAtom, script.id);
    set(pineEditorTitleAtom, script.name);
    set(pineEditorSourceAtom, script.sourceCode);

    const indicators = _get(indicatorsAtom).map((indicator) =>
      indicator.scriptId === script.id
        ? {
            ...indicator,
            name: script.name,
            sourceCode: script.sourceCode,
            separatePane: !definition.overlay,
            requiresHistoryContext: definition.requiresHistoryContext,
          }
        : indicator,
    );
    persistIndicators(_get, set, indicators);

    return script;
  },
);

export const addCustomIndicatorFromScriptAtom = atom(
  null,
  async (_get, set, script: CustomIndicatorScript) => {
    const fullScript =
      script.sourceCode || !script.id
        ? script
        : await fetchFullPineScript(_get, set, script.id);
    if (!fullScript?.sourceCode) {
      set(logAtom, "error", `Pine source is not loaded for ${script.name}`);
      return;
    }
    const cfg = await customIndicatorConfig(fullScript);
    const registry = _get(indicatorsAtom);
    const current = activeIndicatorsFor(_get);
    const existing = current.find(
      (item) => item.scriptId === fullScript.id,
    );
    const indicators = existing
      ? registry.map((item) =>
          item.id === existing.id
            ? {
                ...cfg,
                id: existing.id,
                visible: true,
                inputValues: existing.inputValues,
                styleValues: existing.styleValues,
                chartScope: existing.chartScope,
              }
            : item,
        )
      : [...registry, bindIndicatorToChart(cfg, indicatorContext(_get))];
    persistIndicators(_get, set, indicators);
  },
);

export const addCustomIndicatorFromSourceAtom = atom(
  null,
  async (
    _get,
    set,
    arg: { name: string; sourceCode: string; scriptId?: string | null },
  ) => {
    const definition = await sourceIndicatorDefinition(arg.sourceCode);
    const cfg = await customIndicatorConfig({
      id: arg.scriptId ?? uid("pine-draft"),
      name: arg.name.trim() || definition.name,
      sourceCode: arg.sourceCode,
    });
    const registry = _get(indicatorsAtom);
    const current = activeIndicatorsFor(_get);
    const existing = arg.scriptId
      ? current.find(
          (item) => item.scriptId === arg.scriptId,
        )
      : undefined;
    const indicators = existing
      ? registry.map((item) =>
          item.id === existing.id
            ? {
                ...cfg,
                id: existing.id,
                inputValues: existing.inputValues,
                styleValues: existing.styleValues,
                chartScope: existing.chartScope,
              }
            : item,
        )
      : [...registry, bindIndicatorToChart(cfg, indicatorContext(_get))];
    persistIndicators(_get, set, indicators);
  },
);

export const deletePineScriptAtom = atom(null, async (_get, set, id: string) => {
  const scripts = _get(pineScriptsAtom).filter((item) => item.id !== id);
  commitPineScripts(set, scripts);
  if (_get(pineEditorScriptIdAtom) === id) {
    set(newPineScriptAtom);
  }
  if (_get(backendSessionAtom)) {
    try {
      await deletePineScriptRemote(id);
    } catch (error) {
      set(logAtom, "error", `Pine script delete failed: ${apiMessage(error)}`);
    }
  }
});

export const togglePineFavoriteAtom = atom(null, async (_get, set, id: string) => {
  const nextFavorite =
    !_get(pineScriptsAtom).find((item) => item.id === id)?.favorite;
  const scripts = _get(pineScriptsAtom).map((item) =>
    item.id === id ? { ...item, favorite: !item.favorite } : item,
  );
  commitPineScripts(set, scripts);
  if (_get(backendSessionAtom)) {
    try {
      const saved = backendPineScriptToLocal(
        await updatePineScriptRemote(id, { favorite: nextFavorite }),
      );
      upsertPineScriptLocal(_get, set, saved);
    } catch (error) {
      set(logAtom, "error", `Pine favorite sync failed: ${apiMessage(error)}`);
    }
  }
});
