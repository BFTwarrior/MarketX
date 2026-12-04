"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/hooks/useI18n";
import { cn } from "@/utils/cn";
import type { LineStyle } from "@/types/drawing";
import { TRADINGVIEW_COLOR_PALETTE } from "@/components/ui/colorPickerModel";
import { LINE_WIDTH_OPTIONS } from "./drawing/settings/MiniLineControls";

const TRENDLINE_STYLES: { value: LineStyle; label: string; dash?: string }[] = [
  { value: "solid", label: "Line" },
  { value: "dashed", label: "Dashed line", dash: "6 4" },
  { value: "dotted", label: "Dotted line", dash: "2 4" },
];

const styleDash = (style: LineStyle): string | undefined =>
  TRENDLINE_STYLES.find((item) => item.value === style)?.dash;

/**
 * TradingView's line-shape row is ONE color-with-thickness control (swatch +
 * stroke preview; its popover holds the palette, thickness radios and the
 * line-style radios) flanked by the two endpoint dropdowns. Measured:
 * trigger 75x34, popover 250px wide, section titles 12px rgb(112,112,112),
 * thickness radios 55x30 with 31px bars, style radios 76x32 with 30px segments.
 */
export function TrendlineColorThickness({
  color,
  lineWidth,
  lineStyle,
  open,
  onToggle,
  onClose,
  onColorChange,
  onWidthChange,
  onStyleChange,
}: {
  color: string;
  lineWidth: number;
  lineStyle: LineStyle;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onColorChange: (color: string) => void;
  onWidthChange: (width: number) => void;
  onStyleChange: (style: LineStyle) => void;
}) {
  const { t } = useI18n();
  // The palette/thickness popover is ~400px tall; the dialog body scrolls, so
  // an in-flow absolute popover is clipped. Portal it with fixed coordinates,
  // like TV's own floating menus.
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const menuHeight = 402;
    const below = rect.bottom;
    setAnchor({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 250 - 8)),
      top: below + menuHeight > window.innerHeight - 8
        ? Math.max(8, rect.top - menuHeight)
        : below,
    });
  }, [open]);
  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={t("drawingSettings.colorWithThickness")}
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
        }}
        className="flex h-[34px] w-[75px] items-center gap-1 rounded-[8px] border border-[rgb(235,235,235)] dark:border-terminal-border-strong bg-white dark:bg-terminal-raised px-1 text-ink hover:border-brand"
      >
        <span
          className="h-[24px] w-[24px] shrink-0 rounded-[3px] border border-black/10"
          style={{ background: color }}
        />
        <svg width="30" height="6" viewBox="0 0 30 6" aria-hidden="true">
          <line
            x1="1"
            y1="3"
            x2="29"
            y2="3"
            stroke={color}
            strokeWidth={Math.min(lineWidth, 4)}
            strokeDasharray={styleDash(lineStyle)}
          />
        </svg>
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
            className="popover-panel fixed z-[130] w-[250px] rounded-[8px] border border-[rgb(235,235,235)] dark:border-terminal-border-strong bg-white dark:bg-terminal-raised py-2 text-black dark:text-ink tv-dialog-shadow"
            style={{ left: anchor.left, top: anchor.top }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="px-2">
              {TRADINGVIEW_COLOR_PALETTE.map((row, rowIndex) => (
                <div key={rowIndex} className="flex gap-1 py-[2px]">
                  {row.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      aria-label={preset}
                      onClick={() => onColorChange(preset)}
                      className={cn(
                        "h-[17px] w-[17px] rounded-[2px] border",
                        color.toLowerCase() === preset
                          ? "border-brand ring-1 ring-brand"
                          : "border-black/10",
                      )}
                      style={{ background: preset }}
                    />
                  ))}
                </div>
              ))}
            </div>
            <div className="my-2 h-px bg-[rgb(235,235,235)]" />
            <div className="px-3">
              <div className="pb-1 text-[12px] text-[rgb(112,112,112)]">
                {t("drawingSettings.thickness")}
              </div>
              <div className="flex gap-1">
                {LINE_WIDTH_OPTIONS.map((width) => (
                  <button
                    key={width}
                    type="button"
                    aria-label={`${width}px`}
                    onClick={() => onWidthChange(width)}
                    className={cn(
                      "flex h-[30px] w-[55px] items-center justify-center rounded-[4px]",
                      lineWidth === width ? "bg-brand" : "hover:bg-terminal-hover",
                    )}
                  >
                    <div
                      style={{
                        width: 31,
                        height: width,
                        background: lineWidth === width ? "#fff" : "currentColor",
                      }}
                    />
                  </button>
                ))}
              </div>
            </div>
            <div className="px-3 pt-2">
              <div className="pb-1 text-[12px] text-[rgb(112,112,112)]">
                {t("drawingSettings.lineStyleText")}
              </div>
              <div className="flex gap-1">
                {TRENDLINE_STYLES.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    aria-label={item.label}
                    onClick={() => onStyleChange(item.value)}
                    className={cn(
                      "flex h-[32px] w-[76px] items-center justify-center rounded-[4px]",
                      lineStyle === item.value ? "bg-brand" : "hover:bg-terminal-hover",
                    )}
                  >
                    <svg width="30" height="10" viewBox="0 0 30 10" aria-hidden="true">
                      <line
                        x1="1"
                        y1="5"
                        x2="29"
                        y2="5"
                        stroke={lineStyle === item.value ? "#fff" : "currentColor"}
                        strokeWidth="1.5"
                        strokeDasharray={item.dash}
                      />
                    </svg>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>,
        document.body,
      )}
    </div>
  );
}
