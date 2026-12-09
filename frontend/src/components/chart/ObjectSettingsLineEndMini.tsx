"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/hooks/useI18n";
import { cn } from "@/utils/cn";
import type { LineEnd } from "@/types/drawing";

export function LineEndMini({
  side,
  value,
  open,
  onToggle,
  onChange,
  onClose,
}: {
  side: "start" | "end";
  value: LineEnd;
  open: boolean;
  onToggle: () => void;
  onChange: (value: LineEnd) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const label = side === "start" ? t("drawingSettings.startPointStyle") : t("drawingSettings.endPointStyle");
  // TV's endpoint glyphs: "normal" renders the stroke with a small dot at the
  // managed end; "arrow" renders the stroke with an arrowhead there.
  const dotAt = side === "start" ? 4 : 16;
  const arrowPath = side === "start" ? "M7 2 2 6l5 4" : "m13 2 5 4-5 4";
  const lineX1 = side === "start" ? 6 : 2;
  const lineX2 = side === "start" ? 18 : 14;
  // TV's endpoint menus offer the normal and arrow styles and mark the active row with a blue
  // background + white text (measured from the settings dialog). The menu is
  // portalled for the same reason as the other floating menus: the settings
  // body clips in-flow popovers.
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const menuHeight = 72;
    const below = rect.bottom;
    setAnchor({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 128 - 8)),
      top: below + menuHeight > window.innerHeight - 8
        ? Math.max(8, rect.top - menuHeight)
        : below,
    });
  }, [open]);
  const glyph = (option: LineEnd, white: boolean) => {
    const stroke = white ? "#fff" : "currentColor";
    return option === "normal" ? (
      <svg width="16" height="12" viewBox="0 0 20 12" aria-hidden="true">
        <line x1={lineX1} y1="6" x2={lineX2} y2="6" stroke={stroke} strokeWidth="1.5" />
        <circle cx={dotAt} cy="6" r="1.8" fill={stroke} />
      </svg>
    ) : (
      <svg width="16" height="12" viewBox="0 0 20 12" aria-hidden="true">
        <line x1={lineX1 + (side === "start" ? 3 : 0)} y1="6" x2={lineX2 - (side === "end" ? 3 : 0)} y2="6" stroke={stroke} strokeWidth="1.5" />
        <path d={arrowPath} fill="none" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  };
  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
        }}
        className="flex h-[34px] w-[34px] items-center justify-center rounded-[8px] border border-[rgb(235,235,235)] dark:border-terminal-border-strong bg-terminal-raised text-ink hover:border-brand"
      >
        {glyph(value, false)}
      </button>
      {open && anchor && createPortal(
        <>
          <div
            className="fixed inset-0 z-[120]"
            onClick={(event) => {
              event.stopPropagation();
              onClose();
            }}
          />
          <div
            role="group"
            aria-label={label}
            className="popover-panel fixed z-[130] min-w-[128px] rounded-[8px] border border-[rgb(235,235,235)] dark:border-terminal-border-strong bg-terminal-raised py-1 text-black dark:text-ink tv-dialog-shadow"
            style={{ left: anchor.left, top: anchor.top }}
            onClick={(event) => event.stopPropagation()}
          >
            {(["normal", "arrow"] as const).map((option) => {
              const selected = value === option;
              const optionLabel = option === "normal" ? t("drawingSettings.endpointNormal") : t("drawingSettings.endpointArrow");
              return (
                <button
                  key={option}
                  type="button"
                  aria-label={optionLabel}
                  aria-pressed={selected}
                  onClick={() => {
                    onChange(option);
                    onClose();
                  }}
                  className={cn(
                    "flex h-8 w-full items-center gap-2 px-3 text-left text-[14px] transition-colors",
                    selected ? "bg-brand text-white" : "text-ink hover:bg-terminal-hover",
                  )}
                >
                  {glyph(option, selected)}
                  <span>{optionLabel}</span>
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
