"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import type { LineStyle, PositionStat } from "@/types";
import {
  DEFAULT_POSITION_STATS,
  POSITION_STATS,
} from "@/types";
import { cn } from "@/utils/cn";
import { parseNumberDraft } from "./drawing/tools/positionInput";
import { DRAWING_FONT_SIZES } from "./drawingFontSizes";
import {
  ColorPickerPopover,
  ColorSwatchButton,
} from "@/components/ui/ColorPicker";

/**
 * The shared form controls every drawing-settings dialog is built from:
 * labelled number rows, checkboxes, selects, colour and line-style buttons, and
 * the stats picker.
 *
 * These used to live at the top of `PositionSettingsDialog.tsx` and were already
 * imported by `ObjectSettingsDialog` from there — a dialog acting as a component
 * library. Moving them out makes the dependency direction honest: dialogs depend
 * on the controls, not on each other.
 *
 * Rule for future work: presentational only. Props in, markup out — no store,
 * no drawing mutation. A control that needs to write state takes a callback.
 */

export const FONT_SIZES = DRAWING_FONT_SIZES;

export type Tab = "inputs" | "style" | "coordinates" | "visibility";

/** A number input that keeps its own text so the user can type freely.
 *
 * Most drawing settings can preview live on every valid keystroke.  Position
 * price/tick fields are different: while the user is replacing a value, partial
 * drafts like `6` or `620` are temporarily on the wrong side of entry and would
 * be mirrored/snap-rounded immediately.  `commitMode="blur"` lets those fields
 * behave like TradingView inputs: type the complete number, then commit on blur
 * or Enter.
 */
export function NumberField({
  value,
  onCommit,
  className,
  commitMode = "change",
}: {
  value: number;
  onCommit: (v: number) => void;
  className?: string;
  commitMode?: "change" | "blur";
}) {
  const [text, setText] = useState(String(value));
  const [editing, setEditing] = useState(false);
  const valueText = String(value);
  useEffect(() => {
    if (!editing) setText(valueText);
  }, [editing, valueText]);

  const commitText = () => {
    const parsed = parseNumberDraft(text);
    if (parsed == null) {
      setText(valueText);
      return;
    }
    onCommit(parsed);
    setText(String(parsed));
  };

  return (
    <input
      value={text}
      inputMode="decimal"
      onFocus={() => setEditing(true)}
      onChange={(e) => {
        const next = e.target.value;
        setText(next);
        if (commitMode === "change") {
          const parsed = parseNumberDraft(next);
          if (parsed != null) onCommit(parsed);
        }
      }}
      onBlur={() => {
        if (commitMode === "blur") commitText();
        else if (parseNumberDraft(text) == null) setText(valueText);
        setEditing(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          setText(valueText);
          e.currentTarget.blur();
        }
      }}
      className={cn(
        "h-[34px] rounded-[8px] border border-[rgb(235,235,235)] bg-terminal-raised px-2.5 text-[14px] text-ink outline-hidden transition-colors focus:border-brand focus:ring-1 focus:ring-brand",
        className,
      )}
    />
  );
}

export function Row({
  label,
  children,
  className,
  labelClassName,
  controlsClassName,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
  labelClassName?: string;
  controlsClassName?: string;
}) {
  return (
    <div className={cn("dialog-field-row flex items-center gap-3 py-[5px]", className)}>
      <span className={cn("w-[110px] shrink-0 text-[14px] font-medium text-ink-muted", labelClassName)}>
        {label}
      </span>
      <div className={cn("dialog-field-controls flex flex-1 items-center gap-2", controlsClassName)}>{children}</div>
    </div>
  );
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-1 mt-4 text-xs font-medium tracking-normal text-ink-faint">
      {children}
    </div>
  );
}

export function CheckBox({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        "flex h-[18px] w-[18px] items-center justify-center rounded-[3px] border transition-colors",
        checked
          ? "border-brand bg-brand text-(--accent-contrast)"
          : "border-terminal-border-strong bg-transparent hover:border-brand",
      )}
    >
      {checked && <Check size={13} strokeWidth={3} />}
    </button>
  );
}

export function Select<T extends string | number>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <select
      value={String(value)}
      onChange={(e) => {
        const match = options.find((o) => String(o.value) === e.target.value);
        if (match) onChange(match.value);
      }}
      className={cn(
        "h-[34px] rounded-[8px] border border-[rgb(235,235,235)] bg-terminal-raised px-2.5 text-[14px] text-ink outline-hidden transition-colors focus:border-brand focus:ring-1 focus:ring-brand",
        className,
      )}
    >
      {options.map((o) => (
        <option key={String(o.value)} value={String(o.value)}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/**
 * TradingView-style drawn dropdown (the native <select> popup cannot be
 * aligned pixel-for-pixel with TradingView's menu). Measured from the TV
 * settings dialog: trigger 34px tall with a 1px rgb(235,235,235) border and
 * 8px radius; the floating menu uses 32px rows, 14px black text, and marks the
 * active row with a #2962FF background + white text.
 */
export function TvSelect<T extends string>({
  value,
  options,
  onSelect,
  width = 180,
  label,
  className,
  closeOnSelect = true,
  displayLabel,
}: {
  value: T;
  options: { value: T; label: string; selected?: boolean }[];
  onSelect: (v: T) => void;
  width?: number;
  /** Accessible name for the trigger button. */
  label?: string;
  className?: string;
  /** Multi-select menus (e.g. the TV stats picker) stay open on choice. */
  closeOnSelect?: boolean;
  /** Trigger text override (e.g. a combined state like TV's do not extend). */
  displayLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  // The menu is portalled with viewport-fixed coordinates: the settings body
  // scrolls (`overflow-y-auto`), and an absolutely-positioned menu gets clipped
  // by it — TradingView's 7-item stats menu is 234px tall and was cut off.
  const [anchor, setAnchor] = useState<{ left: number; top: number; width: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const current = displayLabel ?? options.find((o) => o.value === value)?.label ?? "";

  const openMenu = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = rect.width || width;
    const menuHeight = options.length * 32 + 8;
    const below = rect.bottom;
    const flipUp = below + menuHeight > window.innerHeight - 8;
    setAnchor({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8)),
      top: flipUp ? Math.max(8, rect.top - menuHeight) : below,
      width: menuWidth,
    });
    setOpen(true);
  };

  return (
    <div className={cn("relative", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={(event) => {
          event.stopPropagation();
          if (open) setOpen(false);
          else openMenu();
        }}
        className="flex h-[34px] items-center justify-between rounded-[8px] border border-[rgb(235,235,235)] bg-terminal-raised px-2.5 text-[14px] text-ink hover:border-brand"
        style={{ width }}
      >
        <span className="truncate">{current}</span>
        <ChevronDown size={14} className="ml-1 shrink-0 text-ink-faint" />
      </button>
      {open && anchor && createPortal(
        <>
          <div
            className="fixed inset-0 z-[120]"
            onClick={(event) => {
              event.stopPropagation();
              setOpen(false);
            }}
          />
          <div
            role="menu"
            className="popover-panel fixed z-[130] rounded-[8px] border border-[rgb(235,235,235)] dark:border-terminal-border-strong bg-terminal-raised py-1 tv-dialog-shadow"
            style={{ left: anchor.left, top: anchor.top, width: anchor.width }}
            onClick={(event) => event.stopPropagation()}
          >
            {options.map((option) => {
              const active = option.selected ?? option.value === value;
              return (
                <button
                  key={String(option.value)}
                  type="button"
                  role="menuitem"
                  aria-label={option.label}
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelect(option.value);
                    if (closeOnSelect) setOpen(false);
                  }}
                  className={cn(
                    "flex h-8 w-full items-center px-3 text-left text-[14px] transition-colors",
                    active
                      ? "bg-brand text-white"
                      : "text-ink hover:bg-terminal-hover",
                  )}
                >
                  <span className="truncate">{option.label}</span>
                </button>
              );
            })}
          </div>
        </>,
        document.body,
      )}
    </div>
  );
}

export function ColorButton({
  color,
  open,
  onToggle,
  onPick,
}: {
  color: string;
  open: boolean;
  onToggle: () => void;
  onPick: (color: string) => void;
}) {
  return (
    <>
      <ColorSwatchButton color={color} onClick={onToggle} />
      {open && (
        <ColorPickerPopover
          value={color}
          onChange={onPick}
          onClose={onToggle}
        />
      )}
    </>
  );
}

export function LineButton({
  color,
  width,
  style,
  open,
  onToggle,
  onWidth,
  onStyle,
}: {
  color: string;
  width: number;
  style: LineStyle;
  open: boolean;
  onToggle: () => void;
  onWidth: (width: number) => void;
  onStyle: (style: LineStyle) => void;
}) {
  const dash = style === "dashed" ? "6 4" : style === "dotted" ? "2 4" : "";
  return (
    <div className="relative">
      <button
        aria-label="Line style"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        className="flex h-[34px] items-center gap-2 rounded-md border border-terminal-border-strong bg-terminal-raised px-2 hover:border-brand"
      >
        <span className="h-6 w-6 rounded-sm bg-terminal-border-strong" />
        <svg width="31" height="14" className="text-ink" style={{ color }}>
          <line
            x1="1"
            y1="7"
            x2="30"
            y2="7"
            stroke="currentColor"
            strokeDasharray={dash || undefined}
            strokeLinecap="round"
            strokeWidth={width}
          />
        </svg>
      </button>
      {open && (
        <div
          className="popover-panel absolute left-0 top-full z-30 w-[170px] rounded-md border border-terminal-border-strong bg-terminal-panel-2 p-2 shadow-floating"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-2 flex items-center gap-2">
            <span className="text-xs text-ink-faint">Width</span>
            <input
              type="range"
              min={1}
              max={5}
              value={width}
              onChange={(e) => onWidth(Number(e.target.value))}
              className="flex-1 accent-brand"
            />
            <span className="w-6 text-right text-xs text-ink-muted">{width}</span>
          </div>
          {(["solid", "dashed", "dotted"] as LineStyle[]).map((s) => (
            <button
              key={s}
              onClick={() => onStyle(s)}
              className="flex w-full items-center justify-between rounded-sm px-2 py-1.5 hover:bg-terminal-hover"
            >
              <svg width="82" height="12" className="text-ink">
                <line
                  x1="1"
                  y1="6"
                  x2="81"
                  y2="6"
                  stroke="currentColor"
                  strokeDasharray={
                    s === "dashed" ? "6 4" : s === "dotted" ? "2 4" : undefined
                  }
                  strokeWidth="2"
                />
              </svg>
              {style === s && <Check size={13} className="text-brand" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function StatsSelect({
  value,
  onChange,
}: {
  value: PositionStat[];
  onChange: (stats: PositionStat[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const active: PositionStat[] = value.length ? value : ["percent"];
  const label =
    active.length === 1
      ? (POSITION_STATS.find((s) => s.id === active[0])?.label ?? "Stats")
      : `${active.length} stats selected`;
  const toggle = (id: PositionStat) => {
    const next = active.includes(id)
      ? active.filter((s) => s !== id)
      : [...active, id];
    onChange(next.length ? next : ["percent"]);
  };
  return (
    <div className="relative">
      <button
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className="flex h-[34px] w-[180px] items-center justify-between rounded-md border border-terminal-border-strong bg-terminal-raised px-2.5 text-left text-[13px] text-ink-muted hover:border-brand"
      >
        <span className="truncate">{label}</span>
        <ChevronDown size={14} className="text-ink-faint" />
      </button>
      {open && (
        <div
          className="popover-panel absolute left-0 top-full z-30 w-[230px] rounded-md border border-terminal-border-strong bg-terminal-panel-2 p-1 shadow-floating"
          onClick={(e) => e.stopPropagation()}
        >
          {POSITION_STATS.map((s) => (
            <button
              key={s.id}
              onClick={() => toggle(s.id)}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-[12px] text-ink hover:bg-terminal-hover"
            >
              <span
                className={cn(
                  "flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[3px] border",
                  active.includes(s.id)
                    ? "border-brand bg-brand text-(--accent-contrast)"
                    : "border-terminal-border-strong bg-transparent",
                )}
              >
                {active.includes(s.id) && <Check size={13} strokeWidth={3} />}
              </span>
              <span>{s.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
