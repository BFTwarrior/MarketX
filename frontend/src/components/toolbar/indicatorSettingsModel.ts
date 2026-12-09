"use client";

import type {
  IndicatorConfig,
  IndicatorInputValue,
  IndicatorInputValues,
  IndicatorLineStyle,
  IndicatorLineWidth,
  IndicatorStyleValue,
  IndicatorStyleValues,
} from "@/types";
import type {
  PineInputDefinition,
  PineStyleDefinition,
} from "@/services/pineRuntimeTypes";
import type { IndicatorRuntimeDefinition } from "@/services/api/resources/indicatorRuntimeApi";
import {
  indicatorInputsFromConfig,
  indicatorStylesFromConfig,
} from "@/services/indicatorDefinitions";
import { commonStyleDefaults } from "@/services/indicatorStyle";

/**
 * Presentation model for the indicator settings dialog: the local tab union, the
 * option tables its selects render from, and the pure helpers that turn a
 * backend indicator definition into an editable, patchable draft.
 *
 * Extracted from `IndicatorSettingsDialog.tsx` so the dialog body is about
 * rendering and commit flow, while "how a definition becomes form values, and
 * how form values compact back into a patch" lives in one testable place.
 *
 * Rule for future work: no React, no store access here. These must stay pure so
 * the round-trip (definition -> draft -> patch) can be reasoned about alone.
 */

export type SettingsTab = "inputs" | "style" | "visibility";

export interface SettingsDraft {
  visible: boolean;
  inputValues: IndicatorInputValues;
  styleValues: IndicatorStyleValues;
}

export const TIMEFRAME_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "Chart" },
  { value: "1", label: "1 minute" },
  { value: "3", label: "3 minutes" },
  { value: "5", label: "5 minutes" },
  { value: "15", label: "15 minutes" },
  { value: "30", label: "30 minutes" },
  { value: "60", label: "1 hour" },
  { value: "240", label: "4 hours" },
  { value: "D", label: "1 day" },
  { value: "W", label: "1 week" },
];

export const SOURCE_LABELS: Record<string, string> = {
  open: "Open",
  high: "High",
  low: "Low",
  close: "Close",
  hl2: "HL2",
  hlc3: "HLC3",
  ohlc4: "OHLC4",
  hlcc4: "HLCC4",
  volume: "Volume",
};

export const LINE_STYLE_OPTIONS: { value: IndicatorLineStyle; label: string }[] = [
  { value: 0, label: "Solid" },
  { value: 1, label: "Dotted" },
  { value: 2, label: "Dashed" },
  { value: 3, label: "Large dashed" },
  { value: 4, label: "Sparse dotted" },
];

export const LINE_WIDTH_OPTIONS: IndicatorLineWidth[] = [1, 2, 3, 4];
export const PRECISION_OPTIONS = [
  { value: "default", label: "Default" },
  { value: "0", label: "0" },
  { value: "1", label: "1" },
  { value: "2", label: "2" },
  { value: "3", label: "3" },
  { value: "4", label: "4" },
  { value: "5", label: "5" },
  { value: "6", label: "6" },
  { value: "7", label: "7" },
  { value: "8", label: "8" },
];

export function styleFieldKey(
  key: string,
  field: "visible" | "color" | "lineWidth" | "lineStyle",
): string {
  return `${key}.${field}`;
}

export function hexColor(value: IndicatorInputValue | undefined, fallback: string) {
  const color = String(value ?? fallback);
  return /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(color) ? color : fallback;
}

export function coerceFieldValue(
  field: PineInputDefinition,
  value: IndicatorInputValue,
): IndicatorInputValue {
  if (field.kind === "bool") return value === true || value === "true";
  if (field.kind === "int") {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.round(numeric) : Number(field.defaultValue) || 0;
  }
  if (field.kind === "float") {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : Number(field.defaultValue) || 0;
  }
  return String(value);
}

export function defaultInputValues(fields: PineInputDefinition[]): IndicatorInputValues {
  return Object.fromEntries(fields.map((field) => [field.key, field.defaultValue]));
}

export function defaultStyleValues(fields: PineStyleDefinition[]): IndicatorStyleValues {
  const entries: [string, IndicatorStyleValue][] = [];
  for (const field of fields) {
    entries.push([styleFieldKey(field.key, "visible"), field.defaultVisible]);
    if (field.supportsColor) {
      entries.push([styleFieldKey(field.key, "color"), field.defaultColor]);
    }
    if (field.supportsLineWidth && field.defaultLineWidth != null) {
      entries.push([styleFieldKey(field.key, "lineWidth"), field.defaultLineWidth]);
    }
    if (field.supportsLineStyle && field.defaultLineStyle != null) {
      entries.push([styleFieldKey(field.key, "lineStyle"), field.defaultLineStyle]);
    }
  }
  return {
    ...commonStyleDefaults(),
    ...Object.fromEntries(entries),
  };
}

export function compactStyleValues(
  fields: PineStyleDefinition[],
  values: IndicatorStyleValues,
): IndicatorStyleValues {
  const defaults = defaultStyleValues(fields);
  return Object.fromEntries(
    Object.entries(values).filter(([key, value]) => {
      const fallback = defaults[key];
      if (fallback === undefined) return true;
      return String(value) !== String(fallback);
    }),
  );
}

export function currentFieldValue(
  field: PineInputDefinition,
  values: IndicatorInputValues,
): IndicatorInputValue {
  return values[field.key] ?? field.defaultValue;
}

export function initialDraft(
  indicator: IndicatorConfig,
  definition: IndicatorRuntimeDefinition,
): SettingsDraft {
  return {
    visible: indicator.visible !== false,
    inputValues: indicatorInputsFromConfig(definition, indicator),
    styleValues: {
      ...commonStyleDefaults(),
      ...indicatorStylesFromConfig(definition, indicator),
    },
  };
}

export function groupStyleDefinitions(fields: PineStyleDefinition[]) {
  const groups: { name: string; fields: PineStyleDefinition[] }[] = [];
  for (const field of fields) {
    const name = field.group;
    const current = groups[groups.length - 1];
    if (!current || current.name !== name) {
      groups.push({ name, fields: [field] });
    } else {
      current.fields.push(field);
    }
  }
  return groups;
}
