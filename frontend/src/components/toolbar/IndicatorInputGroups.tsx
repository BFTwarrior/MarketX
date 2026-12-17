"use client";

import type { IndicatorInputValue, IndicatorInputValues } from "@/types";
import { groupIndicatorInputRows } from "@/components/toolbar/indicatorSettingsInputRows";
import type { PineInputDefinition } from "@/services/pineRuntimeTypes";
import { cn } from "@/utils/cn";
import { ColorPickerControl } from "@/components/ui/ColorPicker";
import { SOURCE_LABELS, TIMEFRAME_OPTIONS, coerceFieldValue, currentFieldValue, hexColor } from "./indicatorSettingsModel";
import { CheckboxRow, SelectControl, FieldRow } from "./IndicatorFieldControls";

export function InputGroups({
  fields,
  values,
  onChange,
}: {
  fields: PineInputDefinition[];
  values: IndicatorInputValues;
  onChange: (key: string, value: IndicatorInputValue) => void;
}) {
  return (
    <div className="space-y-5">
      {groupIndicatorInputRows(fields).map((group, index) => (
        <div key={`${group.name ?? "default"}:${index}`} className="space-y-3">
          {group.name && (
            <div className="pb-3 pt-1 text-xs font-medium uppercase tracking-wide text-ink-faint">
              {group.name}
            </div>
          )}
          {group.rows.map((row) => (
            row.inline ? (
              <InputInlineRow
                key={row.key}
                fields={row.fields}
                values={values}
                onChange={onChange}
              />
            ) : (
              <InputField
                key={row.key}
                field={row.fields[0]}
                value={currentFieldValue(row.fields[0], values)}
                onChange={(value) => onChange(row.fields[0].key, value)}
              />
            )
          ))}
        </div>
      ))}
    </div>
  );
}

function InputField({
  field,
  value,
  onChange,
}: {
  field: PineInputDefinition;
  value: IndicatorInputValue;
  onChange: (value: IndicatorInputValue) => void;
}) {
  if (field.kind === "bool") {
    return (
      <CheckboxRow
        label={field.title}
        checked={value === true || value === "true"}
        onChange={onChange}
      />
    );
  }

  return (
    <FieldRow label={field.title}>
      <InputControl field={field} value={value} onChange={onChange} />
    </FieldRow>
  );
}

function InputInlineRow({
  fields,
  values,
  onChange,
}: {
  fields: PineInputDefinition[];
  values: IndicatorInputValues;
  onChange: (key: string, value: IndicatorInputValue) => void;
}) {
  const first = fields[0];
  const firstIsToggle = first.kind === "bool";
  const label = first.title || fields.find((field) => field.title)?.title || first.key;
  const controlFields = firstIsToggle ? fields.slice(1) : fields;

  return (
    <div className="flex min-h-[36px] items-center gap-3">
      <div className="w-[72px] shrink-0">
        {firstIsToggle ? (
          <label className="flex cursor-pointer items-center gap-2 text-[14px] font-semibold text-ink-muted">
            <input
              type="checkbox"
              checked={currentFieldValue(first, values) === true || currentFieldValue(first, values) === "true"}
              onChange={(event) => onChange(first.key, event.target.checked)}
              className="h-[18px] w-[18px] rounded-sm border-terminal-border-strong accent-brand"
            />
            <span className="min-w-0 truncate">{label}</span>
          </label>
        ) : (
          <div className="min-w-0 truncate text-[14px] font-semibold text-ink-muted">
            {label}
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-3">
        {controlFields.map((field) => (
          <InputControl
            key={field.key}
            field={field}
            value={currentFieldValue(field, values)}
            onChange={(value) => onChange(field.key, value)}
            compact
          />
        ))}
      </div>
    </div>
  );
}

function InputControl({
  field,
  value,
  onChange,
  compact = false,
}: {
  field: PineInputDefinition;
  value: IndicatorInputValue;
  onChange: (value: IndicatorInputValue) => void;
  compact?: boolean;
}) {
  if (field.kind === "bool") {
    return (
      <label className="flex min-h-[32px] cursor-pointer items-center gap-2 text-[14px] font-medium text-ink-muted">
        <input
          type="checkbox"
          checked={value === true || value === "true"}
          onChange={(event) => onChange(event.target.checked)}
          className="h-[18px] w-[18px] rounded-sm border-terminal-border-strong accent-brand"
        />
        {field.title && <span className="min-w-0 truncate">{field.title}</span>}
      </label>
    );
  }

  if (field.kind === "color") {
    return (
      <ColorPickerControl
        value={hexColor(value, hexColor(field.defaultValue, "#2962ff"))}
        onChange={onChange}
        label={field.title || field.key}
        triggerClassName="bg-terminal-panel-2"
      />
    );
  }

  if (field.kind === "timeframe") {
    const options = field.options?.length
      ? field.options.map((option) => ({ value: String(option), label: String(option) }))
      : TIMEFRAME_OPTIONS;
    return (
      <SelectControl
        value={String(value)}
        options={options}
        onChange={onChange}
        className={compact ? "w-[108px]" : undefined}
      />
    );
  }

  if (field.options?.length) {
    return (
      <SelectControl
        value={String(value)}
        options={field.options.map((option) => ({
          value: String(option),
          label: field.kind === "source"
            ? SOURCE_LABELS[String(option)] ?? String(option)
            : String(option),
        }))}
        onChange={onChange}
        className={compact ? "w-[108px]" : undefined}
      />
    );
  }

  if (field.kind === "int" || field.kind === "float") {
    return (
      <input
        type="number"
        min={field.min}
        max={field.max}
        step={field.step ?? (field.kind === "int" ? 1 : "any")}
        value={String(value)}
        onChange={(event) => onChange(event.target.value)}
        onBlur={(event) => onChange(coerceFieldValue(field, event.target.value))}
        className="h-[34px] w-[100px] shrink-0 rounded-md border border-terminal-border-strong bg-terminal-raised px-3 text-[14px] text-ink outline-hidden transition-colors focus:border-brand focus:ring-1 focus:ring-brand"
      />
    );
  }

  return (
    <input
      value={String(value)}
      onChange={(event) => onChange(event.target.value)}
      className={cn(
        "h-[34px] shrink-0 rounded-md border border-terminal-border-strong bg-terminal-raised px-3 text-[14px] text-ink outline-hidden transition-colors focus:border-brand focus:ring-1 focus:ring-brand",
        compact ? "w-[108px]" : "w-[160px]",
      )}
    />
  );
}
