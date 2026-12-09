"use client";

import { type CSSProperties, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/utils/cn";
import { useI18n } from "@/hooks/useI18n";
import { ChartPopupSurface } from "../../ChartPopupSurface";

// ---------------------------------------------------------------------------
// TradingView menu primitives
// ---------------------------------------------------------------------------

export function MenuRow({
  children,
  selected,
  onClick,
}: {
  children: ReactNode;
  selected?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-9 w-full items-center justify-between gap-3 px-3 text-left text-[14px] transition-colors",
        selected
          // TV: the current style is a dark pill in the light theme; in the dark
          // theme it must stay a *raised* surface with light text, not a pale block.
          ? "bg-ink text-terminal-raised dark:bg-terminal-pressed dark:text-ink"
          : "text-ink hover:bg-terminal-hover",
      )}
    >
      {children}
      {selected && <Check size={14} className="shrink-0" />}
    </button>
  );
}

/** TV "more" menu row: 32px high, 28px icon cell, optional shortcut/arrow. */
export function MoreRow({
  label,
  icon,
  shortcut,
  arrow,
  active,
  onEnter,
  onClick,
}: {
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  arrow?: boolean;
  active?: boolean;
  onEnter?: () => void;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-more-row={label}
      onMouseEnter={onEnter}
      onClick={onClick}
      className={cn(
        "flex h-8 w-full items-center pl-2 pr-3 text-left text-[14px] transition-colors",
        active ? "bg-terminal-hover text-ink" : "text-ink hover:bg-terminal-hover",
      )}
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center text-ink">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {shortcut && (
        <span className="ml-2 shrink-0 text-[13px] text-ink-muted">{shortcut}</span>
      )}
      {arrow && (
        <svg
          className="ml-2 shrink-0 text-ink-muted"
          viewBox="0 0 10 16"
          width="10"
          height="16"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M.6 1.4l1.4-1.4 8 8-8 8-1.4-1.4 6.389-6.532-6.389-6.668z" />
        </svg>
      )}
    </button>
  );
}

/** TV divider block: 13px tall with a 1px line, inset by 4px. */
export function MenuDivider() {
  return (
    <div className="mx-1 my-[6px] h-px bg-terminal-border" role="separator" />
  );
}

/** A popover anchored below the toolbar (TV: 6px radius, shadow only). */
export function Popover({
  children,
  className,
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const { t } = useI18n();
  const surface = (
    <ChartPopupSurface
      dragLabel={t("drawingToolbar.popoverDragHandle")}
      data-drawing-toolbar-popover
      className={cn(
        "absolute z-30 overflow-visible rounded-[6px] bg-terminal-raised shadow-[0_2px_4px_rgba(0,0,0,0.2)]",
        className,
      )}
      style={style}
    >
      {children}
    </ChartPopupSurface>
  );
	return surface;
}

/** TV submenu: opens to the right of the parent menu, aligned to its row. */
export function SubMenu({
  children,
  width,
  top,
}: {
  children: ReactNode;
  width: number;
  top: number;
}) {
  return (
    <div
      data-drawing-toolbar-submenu
      className="absolute z-40 rounded-[6px] bg-terminal-raised py-[6px] shadow-[0_2px_4px_rgba(0,0,0,0.2)]"
      style={{ left: 214, top, width }}
    >
      {children}
    </div>
  );
}
