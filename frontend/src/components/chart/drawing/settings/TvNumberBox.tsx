"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "../../../../utils/cn";

/**
 * TradingView's small number field: a 100×34 rounded slot with 1px #ebebeb
 * border that holds a 70×28 borderless input plus a 22px stepper column of two
 * tiny chevrons. Measured on the trendline dialog (2026-11-14):
 * outer 100×34 r8, inner input 70×28 at (3,3), stepper 22×28 at the right edge.
 */
export function TvNumberBox({
  value,
  onCommit,
  ariaLabel,
  disabled = false,
  min,
  max,
  step = 1,
  precision,
  formatValue,
  className,
}: {
  value: number;
  onCommit: (value: number) => void;
  ariaLabel: string;
  disabled?: boolean;
  min?: number;
  max?: number;
  step?: number;
  /** Decimals used when the field is not being edited. */
  precision?: number;
  /** Overrides `precision` entirely (e.g. a pre-formatted price). */
  formatValue?: (value: number) => string;
  className?: string;
}) {
  const display = formatValue
    ? formatValue(value)
    : precision != null
      ? value.toFixed(precision)
      : String(value);
  const cancelling = useRef(false);
  const [draft, setDraft] = useState(display);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(display);
  }, [display, editing]);

  const clamp = (next: number) => {
    const lowered = min != null ? Math.max(min, next) : next;
    return max != null ? Math.min(max, lowered) : lowered;
  };

  const commit = (raw: string) => {
    const parsed = Number(raw.trim());
    if (raw.trim() !== "" && Number.isFinite(parsed)) onCommit(clamp(parsed));
    else setDraft(display);
  };

  const nudge = (direction: 1 | -1) => {
    const base = Number(draft);
    const next = clamp((Number.isFinite(base) ? base : value) + direction * step);
    onCommit(next);
    setDraft(formatValue ? formatValue(next) : precision != null ? next.toFixed(precision) : String(next));
  };

  return (
    <span
      className={cn(
        "relative inline-flex h-[34px] w-[100px] shrink-0 items-center rounded-[8px] border border-[rgb(235,235,235)] bg-transparent pl-[2px]",
        disabled && "opacity-40",
        className,
      )}
    >
      <input
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        value={draft}
        disabled={disabled}
        onFocus={() => setEditing(true)}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          // Escape blurs the input to cancel; `setDraft` has not landed yet when
          // blur fires, so commit(draft) would push the discarded text. The ref
          // marks the blur as a cancel.
          if (cancelling.current) {
            cancelling.current = false;
          } else {
            commit(draft);
          }
          setEditing(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          else if (event.key === "Escape") {
            // Keep Escape local: the settings dialog closes itself on Escape at
            // the window level, which would swallow a field-level cancel.
            event.preventDefault();
            event.stopPropagation();
            cancelling.current = true;
            setDraft(display);
            event.currentTarget.blur();
          }
        }}
        className="h-[28px] w-[70px] min-w-0 bg-transparent pl-[7px] pr-0 text-[14px] tabular-nums text-ink outline-hidden disabled:cursor-default"
      />
      <span className="absolute right-[3px] top-[3px] flex h-[28px] w-[22px] flex-col items-center justify-center">
        <button
          type="button"
          tabIndex={-1}
          aria-label={`${ariaLabel} increase`}
          disabled={disabled}
          onClick={() => nudge(1)}
          className="flex h-[12px] w-[22px] items-center justify-center text-[rgb(120,123,134)] hover:text-ink disabled:cursor-default"
        >
          <ChevronUp size={11} strokeWidth={2} />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label={`${ariaLabel} decrease`}
          disabled={disabled}
          onClick={() => nudge(-1)}
          className="flex h-[12px] w-[22px] items-center justify-center text-[rgb(120,123,134)] hover:text-ink disabled:cursor-default"
        >
          <ChevronDown size={11} strokeWidth={2} />
        </button>
      </span>
    </span>
  );
}
