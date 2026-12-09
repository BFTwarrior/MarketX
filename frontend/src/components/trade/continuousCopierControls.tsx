"use client";

import type { ReactNode } from "react";
import type {
  ContinuousCopyGroupRuntimeStatus,
  ContinuousCopyTargetRuntimeStatus,
} from "@/types/execution";
import { useI18n } from "@/hooks/useI18n";
import { cn } from "@/utils/cn";
import { localizeRuntimeStatus } from "./continuousCopierModel";

/**
 * The small form controls the continuous copier panel is built from: a runtime
 * badge, a metric, a labelled field, a toggle, integer/percent/protection-point
 * inputs, and an action button.
 *
 * Extracted from `ContinuousCopierPanel.tsx` so that file reads as editor layout
 * and save flow, while these primitives — which every editor inside it reuses —
 * sit in one place.
 *
 * Rule for future work: presentational only. A control that needs to write state
 * takes a callback prop; none of these touch a store.
 */

export function RuntimeBadge({
  status,
}: {
  status: ContinuousCopyGroupRuntimeStatus | ContinuousCopyTargetRuntimeStatus;
}) {
  const { t } = useI18n();
  const tone =
    status === "active"
      ? "bg-bull/10 text-bull"
      : status === "error"
        ? "bg-bear/10 text-bear"
        : status === "degraded" || status === "waiting"
          ? "bg-amber-500/10 text-amber-300"
          : status === "starting" || status === "connecting"
            ? "bg-toolbar-active text-ink"
            : "bg-terminal-hover text-ink-faint";
  return (
    <span
      aria-label={t("copier.runtime.aria", {
        status: localizeRuntimeStatus(t, status),
      })}
      className={cn(
        "shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide",
        tone,
      )}
    >
      {localizeRuntimeStatus(t, status)}
    </span>
  );
}

export function ActivityMetric({
  icon,
  label,
  value,
  alert,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  alert?: boolean;
}) {
  return (
    <div className="min-w-0 border-r border-terminal-border px-2 py-3 last:border-r-0 sm:px-4">
      <span className={cn("flex items-center gap-1 text-ink-faint", alert && "text-bear")}>
        {icon}
        <span className="truncate text-xs uppercase tracking-wide">{label}</span>
      </span>
      <strong className={cn("mt-1 block tabular text-sm text-ink", alert && "text-bear")}>
        {value}
      </strong>
    </div>
  );
}

export function Field({
  label,
  description,
  suffix,
  children,
}: {
  label: string;
  description?: string;
  suffix?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-xs text-ink-faint">
      <span className="flex items-center justify-between gap-2">
        <span className="font-medium text-ink-muted">{label}</span>
        {suffix && <span>{suffix}</span>}
      </span>
      {children}
      {description && <span className="leading-4">{description}</span>}
    </label>
  );
}

export function Toggle({
  label,
  description,
  checked,
  onChange,
  compact,
  disabled,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  compact?: boolean;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-2.5 rounded-lg border border-terminal-border bg-terminal-panel-2/50 p-2.5",
        compact && "min-h-[67px]",
        disabled && "cursor-default opacity-55",
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-(--accent) focus-ring"
      />
      <span className="min-w-0">
        <strong className="block text-xs text-ink">{label}</strong>
        <span className="mt-0.5 block text-xs leading-4 text-ink-faint">
          {description}
        </span>
      </span>
    </label>
  );
}

export function IntegerInput({
  value,
  min = 0,
  onChange,
}: {
  value: number;
  min?: number;
  onChange: (value: number) => void;
}) {
  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      step="1"
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
      className={inputClass}
    />
  );
}

export function ProtectionPointInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  return <IntegerInput value={value} onChange={onChange} />;
}

export function PercentInput({
  value,
  optional,
  onChange,
}: {
  value?: number;
  optional?: boolean;
  onChange: (basisPoints: number | undefined) => void;
}) {
  const { t } = useI18n();
  return (
    <input
      type="number"
      inputMode="decimal"
      min="0.01"
      max="100"
      step="0.01"
      value={value == null ? "" : value / 100}
      placeholder={optional ? t("copier.continuous.disabled") : undefined}
      onChange={(event) =>
        onChange(
          event.target.value
            ? Math.round(Number(event.target.value) * 100)
            : undefined,
        )
      }
      className={inputClass}
    />
  );
}

export function ActionButton({
  icon,
  label,
  danger,
  disabled,
  onClick,
}: {
  icon?: React.ReactNode;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold disabled:cursor-default disabled:opacity-40 focus-ring sm:min-h-9",
        danger
          ? "border-bear/35 bg-bear/5 text-bear hover:bg-bear/10"
          : "border-terminal-border-strong text-ink-muted hover:border-brand/45 hover:text-brand",
      )}
    >
      {icon}
      {label}
    </button>
  );
}


export const inputClass =
  "h-11 min-w-0 w-full rounded-lg border border-terminal-border-strong bg-terminal-bg px-2.5 text-base text-ink outline-hidden placeholder:text-ink-faint focus:border-brand focus-visible:ring-2 focus-visible:ring-brand/35 sm:h-9 sm:text-xs";
