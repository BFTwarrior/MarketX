"use client";

import { atom } from "jotai";
import { bindIndicatorToChart } from "@/components/chart/indicators/indicatorChartScope";
import { type IndicatorRuntimeDefinition } from "@/services/api/resources/indicatorRuntimeApi";
import { type BackendIndicatorPreset } from "@/services/api/resources/indicatorsApi";
import { indicatorConfigFromDefinition } from "@/services/indicatorDefinitionModel";
import {
  crosshairAtom,
  editingIndicatorIdAtom,
  indicatorsAtom,
} from "@/store/chart/chartAtoms";
import {
  commitIndicators,
  indicatorContext,
  queueIndicatorDelete,
} from "@/store/chart/chartKernel";
import { activeIndicatorsAtom } from "@/store/chartStore";
import { type IndicatorConfig } from "@/types/indicators";
import { type Candle } from "@/types/market";
import { uid } from "@/utils/id";

/**
 * The indicator domain's logic layer: adding/toggling/editing/removing presets,
 * plus the crosshair report the chart pushes upward.
 *
 * Split out of `chartStore.ts`; the registry atoms themselves stay in
 * `chartAtoms.ts` and the backend sync queue in `chartKernel.ts`.
 */

export function backendIndicatorToLocal(row: BackendIndicatorPreset): IndicatorConfig {
  return {
    ...row.config,
    id: row.clientId || row.config.id || row.id,
    type: (row.config.type || row.indicatorType) as IndicatorConfig["type"],
    visible: row.visible,
  };
}

function crosshairValuesEqual(
  a: { time: number; candle: Candle | null } | null,
  b: { time: number; candle: Candle | null } | null,
): boolean {
  if (a === b) return true;
  if (!a || !b || a.time !== b.time) return false;
  if (a.candle === b.candle) return true;
  if (!a.candle || !b.candle) return false;
  return a.candle.time === b.candle.time &&
    a.candle.open === b.candle.open &&
    a.candle.high === b.candle.high &&
    a.candle.low === b.candle.low &&
    a.candle.close === b.candle.close &&
    a.candle.volume === b.candle.volume;
}

export const addIndicatorAtom = atom(null, (_get, set, definition: IndicatorRuntimeDefinition) => {
  const cfg = bindIndicatorToChart(
    indicatorConfigFromDefinition(definition, uid("ind")),
    indicatorContext(_get),
  );
  const indicators = [..._get(indicatorsAtom), cfg];
  commitIndicators(_get, set, indicators);
});

export const toggleIndicatorAtom = atom(
  null,
  (_get, set, definition: IndicatorRuntimeDefinition) => {
    const registry = _get(indicatorsAtom);
    const current = _get(activeIndicatorsAtom);
    const matches = current.filter(
      (indicator) => indicator.type === definition.type,
    );
    const has = matches.length > 0;
    const indicators = has
      ? registry.filter(
          (indicator) => !matches.some((match) => match.id === indicator.id),
        )
      : [
          ...registry,
          bindIndicatorToChart(
            indicatorConfigFromDefinition(definition, uid("ind")),
            indicatorContext(_get),
          ),
        ];
    if (has) {
      matches.forEach((indicator) =>
        queueIndicatorDelete(_get, set, indicator.id),
      );
    }
    commitIndicators(_get, set, indicators);
  },
);

export const updateIndicatorAtom = atom(
  null,
  (_get, set, arg: { id: string; patch: Partial<IndicatorConfig> }) => {
    const { id, patch } = arg;
    const indicators = _get(indicatorsAtom).map((i) =>
      i.id === id ? { ...i, ...patch } : i,
    );
    commitIndicators(_get, set, indicators);
  },
);

export const removeIndicatorAtom = atom(null, (_get, set, id: string) => {
  const indicators = _get(indicatorsAtom).filter((i) => i.id !== id);
  queueIndicatorDelete(_get, set, id);
  commitIndicators(_get, set, indicators);
});

export const clearIndicatorsAtom = atom(null, (_get, set) => {
  const active = _get(activeIndicatorsAtom);
  const activeIds = new Set(active.map((indicator) => indicator.id));
  active.forEach((indicator) =>
    queueIndicatorDelete(_get, set, indicator.id),
  );
  const indicators = _get(indicatorsAtom).filter(
    (indicator) => !activeIds.has(indicator.id),
  );
  commitIndicators(_get, set, indicators);
});

export const setCrosshairAtom = atom(
  null,
  (
    _get,
    set,
    c: {
      time: number;
      candle: Candle | null;
    } | null,
  ) => {
    if (crosshairValuesEqual(_get(crosshairAtom), c)) return;
    set(crosshairAtom, c);
  },
);

export const setEditingIndicatorAtom = atom(
  null,
  (_get, set, id: string | null) => {
    set(editingIndicatorIdAtom, id);
  },
);

export const applyIndicatorTemplateAtom = atom(
  null,
  (_get, set, templateIndicators: readonly IndicatorConfig[]) => {
    const active = _get(activeIndicatorsAtom);
    const activeIds = new Set(active.map((indicator) => indicator.id));
    active.forEach((indicator) =>
      queueIndicatorDelete(_get, set, indicator.id),
    );
    const retained = _get(indicatorsAtom).filter(
      (indicator) => !activeIds.has(indicator.id),
    );
    const context = indicatorContext(_get);
    const clones = templateIndicators.map((item) =>
      bindIndicatorToChart(
        {
          ...item,
          id: uid("ind"),
          chartScope: undefined,
        },
        context,
      ),
    );
    commitIndicators(_get, set, [...retained, ...clones]);
  },
);
