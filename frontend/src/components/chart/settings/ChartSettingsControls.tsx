"use client";

import { type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { ColorPickerControl } from "@/components/ui/ColorPicker";
import { Dropdown } from "@/components/ui/Dropdown";
import { cn } from "@/utils/cn";
import styles from "./settingsReference.module.css";

export type SettingsSelectOption = { value: string; label: string; disabled?: boolean };
export type SettingsCopy = (text: string) => string;

const swatchClass = cn(styles.swatch, "size-[34px] cursor-pointer rounded-[6px] border border-terminal-border-strong bg-terminal-raised shadow-none transition hover:border-ink-muted focus-visible:ring-2 focus-visible:ring-ink/30");
const fieldClass = "h-[34px] min-w-0 rounded-[8px] border border-terminal-border bg-terminal-raised px-[7px] text-sm text-ink outline-hidden focus:border-ink focus:ring-1 focus:ring-ink/20";
const labelClass = "text-sm text-ink";

export function SettingsCheckbox({
  label,
  checked,
  onChange,
  copy,
  hint,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  copy: SettingsCopy;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <label className={cn("flex min-h-10 items-center gap-2 text-sm text-ink", disabled && "text-ink-faint", hint && "flex-wrap content-center gap-y-0.5 min-h-[60px]")}>
      <input
        type="checkbox"
        disabled={disabled}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-[18px] shrink-0 accent-ink"
      />
      <span>{copy(label)}</span>
      {hint && <span className="basis-full pl-[26px] text-[13px] leading-5 text-ink-faint">{copy(hint)}</span>}
    </label>
  );
}

/** Data adjustments require provider support. Never infer adjusted prices from raw OHLC. */
export function SettingsDataAdjustment({ label, checked }: { label: string; checked: boolean }) {
  return (
    <label className="flex min-h-10 items-center gap-2 text-sm text-ink-faint">
      <input type="checkbox" checked={checked} disabled className="size-[18px]" />
      <span>{label}</span>
      <span aria-hidden="true" className="grid size-4 place-items-center rounded-full bg-ink-faint text-xs font-bold text-terminal-panel">?</span>
    </label>
  );
}

export function SettingsSelect({
  label,
  value,
  options,
  onChange,
  copy,
  compact = false,
  longMenu = false,
  disabled = false,
}: {
  label: string;
  value: string;
  options: readonly SettingsSelectOption[];
  copy: SettingsCopy;
  compact?: boolean;
  longMenu?: boolean;
} & ({ disabled: true; onChange?: never } | { disabled?: boolean; onChange: (next: string) => void })) {
  const selectedOption = options.find((option) => option.value === value);
  return (
    <div className={cn(
      "min-h-10 items-center",
      compact
        ? "flex justify-start gap-2"
        : "grid grid-cols-[166px_150px] max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]",
    )}>
      <span className={cn(labelClass, compact && "min-w-[66px] shrink-0", disabled && "text-ink-faint")}>{copy(label)}</span>
      {disabled ? (
        <button type="button" disabled aria-label={copy(label)} className={cn(fieldClass, "flex w-[150px] items-center justify-between text-ink-faint")}>
          <span className="truncate">{copy(selectedOption?.label ?? value)}</span>
          <ChevronDown aria-hidden="true" size={16} strokeWidth={1.5} />
        </button>
      ) : <Dropdown
        width={longMenu ? 178 : 150}
        centerSelected={longMenu}
        panelClassName="z-[120] rounded-[8px] border-terminal-border-strong bg-terminal-raised p-1 shadow-popover"
        trigger={(expanded) => (
          <button
            type="button"
            aria-label={copy(label)}
            aria-haspopup="listbox"
            aria-expanded={expanded}
            className={cn(fieldClass, "flex w-[150px] max-w-full items-center justify-between gap-2 text-left focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ink/30", longMenu && styles.zoneTrigger)}
          >
            <span title={longMenu ? selectedOption?.label : undefined} className="truncate">{copy(selectedOption?.label ?? value)}</span>
            <ChevronDown aria-hidden="true" size={16} strokeWidth={1.5} className={cn("shrink-0 text-ink-muted transition-transform duration-150", expanded && "rotate-180")} />
          </button>
        )}
      >
        {(close) => (
          <div role="listbox" aria-label={copy(label)} className={longMenu ? styles.zoneMenu : "space-y-0.5"}
            onKeyDown={(event) => {
              if (!longMenu || !["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
              const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled")];
              const current = items.indexOf(event.target as HTMLButtonElement);
              const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
                : current + (event.key === "ArrowDown" ? 1 : -1);
              event.preventDefault();
              event.stopPropagation();
              items[Math.min(items.length - 1, Math.max(0, next))]?.focus();
            }}
          >
            {options.map((option) => {
              const selected = option.value === value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  disabled={option.disabled}
                  onClick={() => { onChange?.(option.value); close(); }}
                  className={cn(
                    "flex min-h-8 w-full items-center rounded-[4px] px-2.5 text-left text-sm transition-colors",
                    longMenu && "h-8 px-2 py-0 whitespace-nowrap",
                    option.disabled ? "cursor-default text-ink-faint" : selected ? "bg-ink text-terminal-panel" : "text-ink hover:bg-terminal-hover",
                  )}
                >
                  {copy(option.label)}
                </button>
              );
            })}
          </div>
        )}
      </Dropdown>}
    </div>
  );
}

export function SettingsNumber({
  label,
  value,
  onChange,
  min,
  max,
  copy,
  suffix,
  step = 1,
  disabled = false,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  min: number;
  max: number;
  copy: SettingsCopy;
  suffix?: string;
  step?: number;
  disabled?: boolean;
}) {
  return (
    <label className="grid min-h-10 grid-cols-[166px_1fr] items-center gap-2 max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <span className={labelClass}>{copy(label)}</span>
      <span className="flex items-center gap-2">
        <input
          type="number"
          aria-label={copy(label)}
          disabled={disabled}
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next)) onChange(Math.max(min, Math.min(max, next)));
          }}
          className={cn(fieldClass, "w-28")}
        />
        {suffix && <span className="text-xs text-ink-faint">{suffix}</span>}
      </span>
    </label>
  );
}

export function SettingsSlider({
  label,
  value,
  onChange,
  min,
  max,
  copy,
  suffix = "%",
  disabled = false,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  min: number;
  max: number;
  copy: SettingsCopy;
  suffix?: string;
  disabled?: boolean;
}) {
  return (
    <label className="grid min-h-10 grid-cols-[166px_minmax(0,1fr)] items-center gap-2 max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <span className={cn(labelClass, "w-24 shrink-0")}>{copy(label)}</span>
      <input
        type="range"
        aria-label={copy(label)}
        disabled={disabled}
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="min-w-0 flex-1 accent-ink"
      />
      <span className="w-12 text-right text-xs tabular-nums text-ink-muted">{value}{copy(suffix)}</span>
    </label>
  );
}

export function SettingsColor({
  label,
  value,
  onChange,
  copy,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  copy: SettingsCopy;
}) {
  return (
    <div className="grid min-h-10 grid-cols-[166px_150px] items-center gap-2 max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <span className={labelClass}>{copy(label)}</span>
      <ColorPickerControl
        value={value}
        onChange={onChange}
        label={copy(label)}
        side="bottom-end"
        triggerClassName={swatchClass}
      />
    </div>
  );
}

export function SettingsColorPair({
  label,
  pair,
  onChange,
  copy,
}: {
  label: string;
  pair: { up: string; down: string };
  onChange: (next: { up?: string; down?: string }) => void;
  copy: SettingsCopy;
}) {
  return (
    <div className="grid min-h-10 grid-cols-[166px_150px] items-center gap-2 max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <span className={labelClass}>{copy(label)}</span>
      <div className="flex items-center gap-2">
        <ColorPickerControl value={pair.up} onChange={(up) => onChange({ up })} label={copy(label + "上涨")} side="bottom-end" triggerClassName={swatchClass} />
        <ColorPickerControl value={pair.down} onChange={(down) => onChange({ down })} label={copy(label + "下跌")} side="bottom-end" triggerClassName={swatchClass} />
      </div>
    </div>
  );
}

function SettingsColorChip({
  value,
  label,
  onChange,
  copy,
}: {
  value: string;
  label: string;
  onChange: (next: string) => void;
  copy: SettingsCopy;
}) {
  return (
    <ColorPickerControl
      value={value}
      onChange={onChange}
      label={copy(label)}
      side="bottom-end"
      triggerClassName={swatchClass}
    />
  );
}

export function SettingsCandleColorRow({
  label,
  enabled,
  pair,
  onToggle,
  onChange,
  copy,
}: {
  label: string;
  enabled: boolean;
  pair: { up: string; down: string };
  onToggle: (next: boolean) => void;
  onChange: (next: { up?: string; down?: string }) => void;
  copy: SettingsCopy;
}) {
  return (
    <div className="flex min-h-10 items-center gap-2">
      <label className="flex min-w-[66px] shrink-0 items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={enabled} onChange={(event) => onToggle(event.target.checked)} className="size-[18px] accent-ink" />
        <span>{copy(label)}</span>
      </label>
      <SettingsColorChip value={pair.up} onChange={(up) => onChange({ up })} label={`${label}上涨颜色`} copy={copy} />
      <SettingsColorChip value={pair.down} onChange={(down) => onChange({ down })} label={`${label}下跌颜色`} copy={copy} />
    </div>
  );
}

export function SettingsGridLineRow({
  label,
  visible,
  value,
  opacity,
  onChange,
  copy,
}: {
  label: string;
  visible: boolean;
  value: string;
  opacity: number;
  onChange: (patch: { visible?: boolean; color?: string; opacity?: number }) => void;
  copy: SettingsCopy;
}) {
  return (
    <div className="grid min-h-10 grid-cols-[166px_150px] items-center gap-3 max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <label className="flex min-w-0 items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={visible} onChange={(event) => onChange({ visible: event.target.checked })} className="size-[18px] accent-ink" />
        <span>{copy(label)}</span>
      </label>
      <ColorPickerControl
        value={value}
        opacity={opacity}
        onChange={(colorValue) => onChange({ color: colorValue })}
        onOpacityChange={(next) => onChange({ opacity: next })}
        label={copy(`${label}颜色`)}
        side="bottom-end"
        triggerClassName={swatchClass}
      />
    </div>
  );
}

export function SettingsGroup({
  title,
  children,
  copy,
}: {
  title: string;
  children: ReactNode;
  copy: SettingsCopy;
}) {
  return (
    <section className="space-y-2.5 pb-4 last:pb-0">
      <h3 className="pb-0.5 text-[11px] leading-4 font-normal text-ink-muted">{copy(title)}</h3>
      {children}
    </section>
  );
}
