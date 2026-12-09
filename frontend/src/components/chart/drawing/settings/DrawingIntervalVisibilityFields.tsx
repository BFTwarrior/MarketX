"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import {
  TIMEFRAMES,
  type DrawingIntervalRange,
  type DrawingIntervalVisibility,
  type Timeframe,
} from "../../../../types";
import { cn } from "../../../../utils/cn";
import {
  DRAWING_VISIBILITY_BANDS,
  defaultDrawingVisibilityRanges,
  normalizeDrawingIntervalVisibility,
  rangesFromTimeframes,
  updateDrawingIntervalCategory,
  updateVisibilityRange,
} from "../visibility/drawingIntervalVisibility";
import { useI18n } from "@/hooks/useI18n";
import type { TranslationKey } from "@/i18n/localization";
import { TvNumberBox } from "./TvNumberBox";

/**
 * TradingView's "Visible ranges" tab: one row per bar-width unit, each with a
 * checkbox, the unit name, a from input, a two-handle range slider and a to
 * input. Ticks and Range charts are independent checkbox-only categories.
 */
const BAND_LABEL_KEYS: Record<DrawingIntervalRange["unit"], TranslationKey> = {
  s: "drawingSettings.visibility.seconds",
  m: "drawingSettings.visibility.minutes",
  H: "drawingSettings.visibility.hours",
  D: "drawingSettings.visibility.days",
  W: "drawingSettings.visibility.weeks",
  M: "drawingSettings.visibility.months",
};

function VisibilityCheckbox({
  checked,
  disabled,
  label,
  onToggle,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onToggle?: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onToggle?.(!checked)}
      className={cn(
        "flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] border bg-transparent p-0 transition-colors",
        checked
          ? "border-[#2962ff]"
          : "border-[#6a6d75] hover:border-[#8b8f98]",
        disabled && "cursor-default opacity-40 hover:border-[#6a6d75]",
      )}
    >
      <span
        className={cn(
          "flex h-4 w-4 items-center justify-center rounded-[2px] border",
          checked
            ? "border-[#2962ff] bg-[#2962ff] text-white"
            : "border-transparent bg-transparent",
        )}
      >
        {checked ? <Check size={11} strokeWidth={3} aria-hidden /> : null}
      </span>
    </button>
  );
}

/** A number input that keeps its own draft text so a value can be retyped. */
function BandBoundInput({
  ariaLabel,
  value,
  min,
  max,
  disabled,
  onCommit,
}: {
  ariaLabel: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onCommit: (next: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [editing, setEditing] = useState(false);
  const valueText = String(value);

  useEffect(() => {
    if (!editing) setDraft(valueText);
  }, [editing, valueText]);

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === "") return false;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return false;
    onCommit(Math.min(max, Math.max(min, Math.round(parsed))));
    return true;
  };

  return (
    <input
      aria-label={ariaLabel}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      step={1}
      disabled={disabled}
      value={draft}
      onFocus={() => setEditing(true)}
      onChange={(event) => {
        setDraft(event.target.value);
        commit(event.target.value);
      }}
      onBlur={() => {
        if (!commit(draft)) setDraft(valueText);
        setEditing(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        } else if (event.key === "Escape") {
          setDraft(valueText);
          setEditing(false);
          event.currentTarget.blur();
        }
      }}
      className={cn(
        "h-7 w-10 shrink-0 rounded-[4px] border border-terminal-border-strong bg-terminal-raised px-1 text-center text-xs tabular-nums text-ink outline-hidden transition-colors focus:border-brand focus:ring-1 focus:ring-brand",
        "disabled:cursor-default disabled:opacity-40",
        "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
      )}
    />
  );
}

/** Two native range inputs stacked on one track: TradingView's dual slider. */
function DualRangeSlider({
  min,
  max,
  from,
  to,
  startLabel,
  endLabel,
  disabled,
  onChange,
}: {
  min: number;
  max: number;
  from: number;
  to: number;
  startLabel: string;
  endLabel: string;
  disabled?: boolean;
  onChange: (from: number, to: number) => void;
}) {
  const span = Math.max(1, max - min);
  const fromPercent = ((from - min) / span) * 100;
  const toPercent = ((to - min) / span) * 100;
  const thumbClass = cn(
    "pointer-events-none absolute inset-x-0 top-1/2 h-4 w-full -translate-y-1/2 appearance-none bg-transparent outline-hidden",
    "disabled:cursor-default disabled:opacity-40",
    "[&::-webkit-slider-runnable-track]:bg-transparent",
    "[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#2962ff] [&::-webkit-slider-thumb]:bg-white",
    "[&::-moz-range-track]:bg-transparent",
    "[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:cursor-pointer [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-[#2962ff] [&::-moz-range-thumb]:bg-white",
  );

  return (
    <div data-band-slider className="relative h-5 min-w-0 flex-1">
      <div className="pointer-events-none absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-terminal-border-strong" />
      <div
        className="pointer-events-none absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-brand"
        style={{ left: `${fromPercent}%`, right: `${100 - toPercent}%` }}
      />
      <input
        type="range"
        aria-label={startLabel}
        min={min}
        max={max}
        step={1}
        value={from}
        disabled={disabled}
        onChange={(event) => {
          const next = Math.min(Number(event.target.value), to);
          onChange(next, to);
        }}
        className={cn(thumbClass, "z-[2]")}
      />
      <input
        type="range"
        aria-label={endLabel}
        min={min}
        max={max}
        step={1}
        value={to}
        disabled={disabled}
        onChange={(event) => {
          const next = Math.max(Number(event.target.value), from);
          onChange(from, next);
        }}
        className={cn(thumbClass, "z-[3]")}
      />
    </div>
  );
}

/** TradingView's 18px black checkbox (measured 2026-11-14). */
function TvVisibilityCheckbox({
  checked,
  disabled,
  label,
  onToggle,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onToggle?: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onToggle?.(!checked)}
      className={cn(
        "flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[3px] border p-0 transition-colors",
        checked ? "border-[rgb(34,34,34)] bg-[rgb(34,34,34)] text-white" : "border-[rgb(176,176,176)] bg-transparent",
        disabled && "cursor-default opacity-40",
      )}
    >
      {checked ? <Check size={11} strokeWidth={3} aria-hidden /> : null}
    </button>
  );
}

/**
 * TradingView's two-handle range slider: 100×10 #ebebeb track with a #464646
 * fill between the 12px white handles. Handles are inset by their own radius,
 * so the left handle at minimum sits 9px into the 109px slot.
 */
function TvRangeSlider({
  min,
  max,
  from,
  to,
  startLabel,
  endLabel,
  disabled,
  onChange,
}: {
  min: number;
  max: number;
  from: number;
  to: number;
  startLabel: string;
  endLabel: string;
  disabled?: boolean;
  onChange: (from: number, to: number) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<"from" | "to" | null>(null);
  const span = Math.max(1, max - min);
  const fromPct = Math.min(1, Math.max(0, (from - min) / span));
  const toPct = Math.min(1, Math.max(0, (to - min) / span));

  const moveTo = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || !dragging.current) return;
    // Handles are 12px wide and their centres travel between 6px and
    // width-6px, so map the pointer into that inner span instead of the raw
    // track edges (mismatch showed up as a 6px offset at both ends).
    const inset = 6;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left - inset) / Math.max(1, rect.width - inset * 2)));
    const raw = Math.round(min + ratio * span);
    if (dragging.current === "from") onChange(Math.min(raw, to), to);
    else onChange(from, Math.max(raw, from));
  };

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      if (!dragging.current) return;
      event.preventDefault();
      moveTo(event.clientX);
    };
    const stop = () => {
      dragging.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stop);
    };
  });

  const handleKey = (which: "from" | "to", delta: number) => {
    if (which === "from") onChange(Math.max(min, Math.min(from + delta, to)), to);
    else onChange(from, Math.min(max, Math.max(to + delta, from)));
  };

  const handles = [
    { which: "from" as const, pct: fromPct, label: startLabel, value: from },
    { which: "to" as const, pct: toPct, label: endLabel, value: to },
  ];

  return (
    <div
      className={cn("relative h-[34px] w-[109px] shrink-0", disabled && "opacity-40")}
      data-band-slider
    >
      <div
        ref={trackRef}
        className="absolute left-[9px] top-1/2 h-[10px] w-[100px] -translate-y-1/2 rounded-[5px] bg-[rgb(235,235,235)]"
      />
      <div
        className="pointer-events-none absolute top-1/2 h-[10px] -translate-y-1/2 bg-[rgb(70,70,70)]"
        style={{
          left: 15 + fromPct * 88,
          width: Math.max(0, (toPct - fromPct) * 88),
        }}
      />
      {handles.map((handle) => (
        <button
          key={handle.which}
          type="button"
          role="slider"
          aria-label={handle.label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={handle.value}
          disabled={disabled}
          onPointerDown={(event) => {
            event.preventDefault();
            dragging.current = handle.which;
          }}
          onKeyDown={(event) => {
            const delta = event.key === "ArrowRight" || event.key === "ArrowUp"
              ? 1
              : event.key === "ArrowLeft" || event.key === "ArrowDown"
                ? -1
                : 0;
            if (delta) {
              event.preventDefault();
              handleKey(handle.which, delta);
            }
          }}
          className="absolute top-1/2 h-[12px] w-[12px] -translate-y-1/2 cursor-pointer rounded-full border border-[rgb(70,70,70)] bg-white p-0 disabled:cursor-default"
          style={{ left: 9 + handle.pct * 88 }}
        />
      ))}
    </div>
  );
}

function TrendlineIntervalVisibility({
  value,
  onChange,
}: {
  value: DrawingIntervalVisibility | undefined;
  onChange: (value: DrawingIntervalVisibility | undefined) => void;
}) {
  const { t } = useI18n();

  const normalized = normalizeDrawingIntervalVisibility(value);
  const persisted = normalized?.ranges ?? (normalized
    ? rangesFromTimeframes(normalized.timeframes)
    : defaultDrawingVisibilityRanges());
  const persistedByUnit = new Map(persisted.map((band) => [band.unit, band] as const));
  const bands = DRAWING_VISIBILITY_BANDS.map<DrawingIntervalRange>((definition) => {
    const saved = persistedByUnit.get(definition.unit);
    return saved
      ? { ...saved }
      : { unit: definition.unit, from: definition.from, to: definition.to, enabled: false };
  });
  const bandByUnit = new Map(bands.map((band) => [band.unit, band] as const));
  const base: DrawingIntervalVisibility = {
    timeframes: normalized?.timeframes ?? TIMEFRAMES,
    ranges: bands,
  };
  const updateBand = (
    unit: DrawingIntervalRange["unit"],
    patch: Partial<Omit<DrawingIntervalRange, "unit">>,
  ) => onChange(updateVisibilityRange(base, unit, patch));

  return (
    <div data-interval-visibility data-coordinate-variant="trendline" role="group" aria-label={t("drawingSettings.visibility.title")}>
      {/* TV leaves these two rows untranslated — they read "ticks" / "Ranges"
          even in the Chinese interface. */}
      <div data-visibility-row="ticks" className="flex h-[50px] items-center gap-2">
        <TvVisibilityCheckbox
          checked={normalized?.showOnTicks ?? true}
          label={t("drawingSettings.visibility.ticks")}
          onToggle={(enabled) => onChange(updateDrawingIntervalCategory(value, "ticks", enabled))}
        />
        <span className="text-[14px] font-normal text-ink">ticks</span>
      </div>

      {DRAWING_VISIBILITY_BANDS.map((definition) => {
        const band = bandByUnit.get(definition.unit)!;
        const label = t(BAND_LABEL_KEYS[definition.unit]);
        return (
          <div
            key={definition.unit}
            data-visibility-band={definition.unit}
            className="flex h-[50px] items-center"
          >
            <div className="flex w-[74px] shrink-0 items-center gap-2">
              <TvVisibilityCheckbox
                checked={band.enabled}
                label={t("drawingSettings.visibility.showBand", { band: label })}
                onToggle={(enabled) => updateBand(definition.unit, { enabled })}
              />
              <span className="text-[14px] font-normal text-ink">{label}</span>
            </div>
            <TvNumberBox
              ariaLabel={t("drawingSettings.visibility.bandStart", { band: label })}
              value={band.from}
              min={definition.from}
              max={definition.to}
              disabled={!band.enabled}
              onCommit={(from) => updateBand(definition.unit, { from })}
            />
            <TvRangeSlider
              min={definition.from}
              max={definition.to}
              from={band.from}
              to={band.to}
              startLabel={t("drawingSettings.visibility.bandStart", { band: label })}
              endLabel={t("drawingSettings.visibility.bandEnd", { band: label })}
              disabled={!band.enabled}
              onChange={(from, to) => updateBand(definition.unit, { from, to })}
            />
            <TvNumberBox
              className="ml-2"
              ariaLabel={t("drawingSettings.visibility.bandEnd", { band: label })}
              value={band.to}
              min={definition.from}
              max={definition.to}
              disabled={!band.enabled}
              onCommit={(to) => updateBand(definition.unit, { to })}
            />
          </div>
        );
      })}

      <div data-visibility-row="ranges" className="flex h-[50px] items-center gap-2">
        <TvVisibilityCheckbox
          checked={normalized?.showOnRange ?? true}
          label={t("drawingSettings.visibility.ranges")}
          onToggle={(enabled) => onChange(updateDrawingIntervalCategory(value, "range", enabled))}
        />
        <span className="text-[14px] font-normal text-ink">Ranges</span>
      </div>
    </div>
  );
}

export function DrawingIntervalVisibilityFields({
  value,
  onChange,
  variant = "default",
}: {
  value: DrawingIntervalVisibility | undefined;
  /** Kept so ObjectSettingsDialog / PositionSettingsDialog keep their call signature. */
  currentTimeframe: Timeframe;
  onChange: (value: DrawingIntervalVisibility | undefined) => void;
  /**
   * `trendline` matches TradingView's object-settings visibility tab: no
   * "On chart" row, no section heading, 50px cells, 18px checkboxes and the
   * 100-wide number fields + dual slider from the live dialog (2026-11-14).
   */
  variant?: "default" | "trendline";
}) {
  const { t } = useI18n();

  if (variant === "trendline") {
    return <TrendlineIntervalVisibility value={value} onChange={onChange} />;
  }

  // Drawings saved before `ranges` existed only list intervals; derive bands
  // from that list so the editor opens on their real selection instead of
  // silently switching them to "all intervals".
  const normalized = normalizeDrawingIntervalVisibility(value);
  const persisted = normalized?.ranges ?? (normalized
    ? rangesFromTimeframes(normalized.timeframes)
    : defaultDrawingVisibilityRanges());
  const persistedByUnit = new Map(persisted.map((band) => [band.unit, band] as const));
  // Always hand a complete band list to the data layer: a persisted payload can
  // be partial, and the editor owns all six rows.
  const bands = DRAWING_VISIBILITY_BANDS.map<DrawingIntervalRange>((definition) => {
    const saved = persistedByUnit.get(definition.unit);
    return saved
      ? { ...saved }
      : { unit: definition.unit, from: definition.from, to: definition.to, enabled: false };
  });
  const bandByUnit = new Map(bands.map((band) => [band.unit, band] as const));
  const base: DrawingIntervalVisibility = {
    timeframes: normalized?.timeframes ?? TIMEFRAMES,
    ranges: bands,
  };
  const updateBand = (
    unit: DrawingIntervalRange["unit"],
    patch: Partial<Omit<DrawingIntervalRange, "unit">>,
  ) => onChange(updateVisibilityRange(base, unit, patch));

  return (
    <div
      className="space-y-1"
      data-interval-visibility
      role="group"
      aria-label={t("drawingSettings.visibility.title")}
    >
      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">
        {t("drawingSettings.visibility.title")}
      </div>

      <div data-visibility-row="ticks" className="flex items-center gap-1.5 py-1">
        <div className="flex w-11 shrink-0 justify-center">
          <VisibilityCheckbox
            checked={normalized?.showOnTicks ?? true}
            label={t("drawingSettings.visibility.ticks")}
            onToggle={(enabled) => onChange(updateDrawingIntervalCategory(value, "ticks", enabled))}
          />
        </div>
        <span className="w-14 shrink-0 truncate text-[12px] font-medium text-ink-muted">
          {t("drawingSettings.visibility.ticks")}
        </span>
      </div>

      {DRAWING_VISIBILITY_BANDS.map((definition) => {
        const band = bandByUnit.get(definition.unit)!;
        const label = t(BAND_LABEL_KEYS[definition.unit]);
        return (
          <div
            key={definition.unit}
            data-visibility-band={definition.unit}
            className="flex items-center gap-1.5 py-1"
          >
            <div className="flex w-11 shrink-0 justify-center">
              <VisibilityCheckbox
                checked={band.enabled}
                label={t("drawingSettings.visibility.showBand", { band: label })}
                onToggle={(enabled) => updateBand(definition.unit, { enabled })}
              />
            </div>
            <span className="w-14 shrink-0 truncate text-[12px] font-medium text-ink-muted">
              {label}
            </span>
            <BandBoundInput
              ariaLabel={t("drawingSettings.visibility.bandStart", { band: label })}
              value={band.from}
              min={definition.from}
              max={definition.to}
              disabled={!band.enabled}
              onCommit={(from) => updateBand(definition.unit, { from })}
            />
            <DualRangeSlider
              min={definition.from}
              max={definition.to}
              from={band.from}
              to={band.to}
              startLabel={t("drawingSettings.visibility.bandStart", { band: label })}
              endLabel={t("drawingSettings.visibility.bandEnd", { band: label })}
              disabled={!band.enabled}
              onChange={(from, to) => updateBand(definition.unit, { from, to })}
            />
            <BandBoundInput
              ariaLabel={t("drawingSettings.visibility.bandEnd", { band: label })}
              value={band.to}
              min={definition.from}
              max={definition.to}
              disabled={!band.enabled}
              onCommit={(to) => updateBand(definition.unit, { to })}
            />
          </div>
        );
      })}

      <div
        data-visibility-row="ranges"
        className="mt-1 flex items-center gap-1.5 border-t border-terminal-border py-1 pt-2"
      >
        <div className="flex w-11 shrink-0 justify-center">
          <VisibilityCheckbox
            checked={normalized?.showOnRange ?? true}
            label={t("drawingSettings.visibility.ranges")}
            onToggle={(enabled) => onChange(updateDrawingIntervalCategory(value, "range", enabled))}
          />
        </div>
        <span className="w-14 shrink-0 truncate text-[12px] font-medium text-ink-muted">
          {t("drawingSettings.visibility.ranges")}
        </span>
      </div>
    </div>
  );
}
