"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/utils/cn";
import { DRAWING_TOOLBAR_BUTTON_CLASS as BUTTON_CLASS } from "./drawingToolbarConstants";

// ---------------------------------------------------------------------------
// TradingView button primitive
// ---------------------------------------------------------------------------

export function TvButton({
  action,
  label,
  children,
  active,
  danger,
  width,
  onClick,
}: {
  action: string;
  label: string;
  children: ReactNode;
  active?: boolean;
  danger?: boolean;
  width?: number;
  onClick: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  return (
    <span
      className="relative flex shrink-0"
      onMouseEnter={() => {
        if (!active) setHovered(true);
      }}
      onMouseLeave={() => setHovered(false)}
      onFocus={(e) => {
        // Ignore mouse-click focus so opening a dropdown never pins the tooltip.
        if (!active && e.target.matches(":focus-visible")) setHovered(true);
      }}
      onBlur={() => setHovered(false)}
    >
      <button
        type="button"
        data-drawing-toolbar-action={action}
        aria-label={label}
        aria-pressed={active ?? false}
        onClick={() => {
          setHovered(false);
          onClick();
        }}
        style={width ? { width } : undefined}
        className={cn(
          BUTTON_CLASS,
          !width && "w-[38px]",
          active && "bg-brand/10 text-brand",
          // TradingView marks destructive actions with the glyph and the
          // hover label, never with a red wash: measured hover swatch is
          // neutral (242,242,242). A red background would be our invention.
          danger && "hover:bg-toolbar-hover hover:text-bear",
        )}
      >
        {children}
      </button>
      {hovered && !active && (
        <span
          role="tooltip"
          data-drawing-toolbar-tooltip={action}
          className="pointer-events-none absolute left-1/2 top-full z-50 mt-[6px] -translate-x-1/2 whitespace-nowrap rounded-[2px] bg-[#222222] px-[8px] py-[3px] text-[13px] leading-[18px] text-[#f2f2f2]"
        >
          {label}
          <span className="absolute bottom-full left-1/2 h-0 w-0 -translate-x-1/2 border-x-[4px] border-b-[4px] border-x-transparent border-b-[#222222]" />
        </span>
      )}
    </span>
  );
}
