"use client";

import type { IndicatorStyleValue, IndicatorStyleValues } from "@/types";
import type { PineStyleDefinition } from "@/services/pineRuntimeTypes";
import {
  STYLE_INPUTS_IN_STATUS_LINE_KEY, STYLE_LABELS_ON_PRICE_SCALE_KEY,
  STYLE_OUTPUT_PRECISION_KEY, STYLE_VALUES_IN_STATUS_LINE_KEY,
} from "@/services/indicatorStyle";
import type { TranslationKey } from "@/i18n/localization";
import { ColorPickerControl } from "@/components/ui/ColorPicker";
import {
  LINE_STYLE_OPTIONS, LINE_WIDTH_OPTIONS, PRECISION_OPTIONS, groupStyleDefinitions, hexColor,
  styleFieldKey,
} from "./indicatorSettingsModel";
import { CheckboxRow, SelectControl, FieldRow } from "./IndicatorFieldControls";

export function StyleGroups({
  fields,
  values,
  onChange,
}: {
  fields: PineStyleDefinition[];
  values: IndicatorStyleValues;
  onChange: (key: string, value: IndicatorStyleValue) => void;
}) {
  return (
    <div className="space-y-5">
      {groupStyleDefinitions(fields).map((group) => (
        <div key={group.name} className="space-y-3">
          <div className="pb-3 pt-1 text-xs font-medium uppercase tracking-wide text-ink-faint">
            {group.name}
          </div>
          {group.fields.map((field) => (
            <StyleRow
              key={field.key}
              field={field}
              values={values}
              onChange={onChange}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function styleBoolValue(
  values: IndicatorStyleValues,
  key: string,
  fallback: boolean,
): boolean {
  const value = values[key];
  if (value === undefined) return fallback;
  return value === true || value === "true";
}

export function CommonStyleOptions({
  values,
  onChange,
  t,
}: {
  values: IndicatorStyleValues;
  onChange: (key: string, value: IndicatorStyleValue) => void;
  t: (key: TranslationKey) => string;
}) {
  const precisionOptions = [
    { value: "default", label: t("indicatorSettings.precision.default") },
    ...PRECISION_OPTIONS.slice(1),
  ];
  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="pb-3 pt-1 text-xs font-medium uppercase tracking-wide text-ink-faint">
          {t("indicatorSettings.outputValues")}
        </div>
        <FieldRow label={t("indicatorSettings.precision")}>
          <SelectControl
            value={String(values[STYLE_OUTPUT_PRECISION_KEY] ?? "default")}
            options={precisionOptions}
            onChange={(value) => onChange(STYLE_OUTPUT_PRECISION_KEY, value)}
          />
        </FieldRow>
        <CheckboxRow
          label={t("indicatorSettings.labelsOnPriceScale")}
          checked={styleBoolValue(values, STYLE_LABELS_ON_PRICE_SCALE_KEY, true)}
          onChange={(checked) => onChange(STYLE_LABELS_ON_PRICE_SCALE_KEY, checked)}
        />
        <CheckboxRow
          label={t("indicatorSettings.valuesInStatusLine")}
          checked={styleBoolValue(values, STYLE_VALUES_IN_STATUS_LINE_KEY, true)}
          onChange={(checked) => onChange(STYLE_VALUES_IN_STATUS_LINE_KEY, checked)}
        />
      </div>

      <div className="space-y-3">
        <div className="pb-3 pt-1 text-xs font-medium uppercase tracking-wide text-ink-faint">
          {t("indicatorSettings.inputValues")}
        </div>
        <CheckboxRow
          label={t("indicatorSettings.inputsInStatusLine")}
          checked={styleBoolValue(values, STYLE_INPUTS_IN_STATUS_LINE_KEY, true)}
          onChange={(checked) => onChange(STYLE_INPUTS_IN_STATUS_LINE_KEY, checked)}
        />
      </div>
    </div>
  );
}

function styleValue<T extends IndicatorStyleValue>(
  values: IndicatorStyleValues,
  key: string,
  fallback: T,
): T {
  const value = values[key];
  return (value === undefined ? fallback : value) as T;
}

function StyleRow({
  field,
  values,
  onChange,
}: {
  field: PineStyleDefinition;
  values: IndicatorStyleValues;
  onChange: (key: string, value: IndicatorStyleValue) => void;
}) {
  const visibleKey = styleFieldKey(field.key, "visible");
  const colorKey = styleFieldKey(field.key, "color");
  const widthKey = styleFieldKey(field.key, "lineWidth");
  const lineStyleKey = styleFieldKey(field.key, "lineStyle");
  const visible = styleValue(values, visibleKey, field.defaultVisible);
  const color = hexColor(
    styleValue(values, colorKey, field.defaultColor),
    field.defaultColor,
  );
  const width = Number(styleValue(values, widthKey, field.defaultLineWidth ?? 2));
  const lineStyleValue = Number(
    styleValue(values, lineStyleKey, field.defaultLineStyle ?? 0),
  );

  return (
    <div className="grid min-h-[36px] grid-cols-[1fr_auto] items-center gap-3">
      <label className="flex min-w-0 cursor-pointer items-center gap-2 text-[14px] font-medium text-ink-muted">
        <input
          type="checkbox"
          checked={visible === true}
          onChange={(event) => onChange(visibleKey, event.target.checked)}
          className="h-[18px] w-[18px] rounded-sm border-terminal-border-strong accent-brand"
        />
        <span className="min-w-0 truncate">{field.title}</span>
      </label>

      <div className="flex items-center gap-2">
        {field.supportsColor && (
          <ColorPickerControl
            value={color}
            onChange={(nextColor) => onChange(colorKey, nextColor)}
            label={`${field.title} color`}
            triggerClassName="h-[30px] w-[30px] bg-terminal-panel-2"
          />
        )}
        {field.supportsLineWidth && (
          <select
            value={Number.isFinite(width) ? String(width) : String(field.defaultLineWidth ?? 2)}
            onChange={(event) => onChange(widthKey, Number(event.target.value))}
            className="h-[30px] w-[54px] rounded-md border border-terminal-border-strong bg-terminal-raised px-2 text-[13px] text-ink outline-hidden transition-colors focus:border-brand focus:ring-1 focus:ring-brand"
            aria-label={`${field.title} line width`}
          >
            {LINE_WIDTH_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        )}
        {field.supportsLineStyle && (
          <select
            value={Number.isFinite(lineStyleValue) ? String(lineStyleValue) : String(field.defaultLineStyle ?? 0)}
            onChange={(event) => onChange(lineStyleKey, Number(event.target.value))}
            className="h-[30px] w-[104px] rounded-md border border-terminal-border-strong bg-terminal-raised px-2 text-[13px] text-ink outline-hidden transition-colors focus:border-brand focus:ring-1 focus:ring-brand"
            aria-label={`${field.title} line style`}
          >
            {LINE_STYLE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}
