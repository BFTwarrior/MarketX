"use client";

import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import type { Timeframe } from "@/types";
import {
  CUSTOM_INTERVAL_TYPES,
  type CustomIntervalType,
  customIntervalToTimeframe,
  timeframeMenuLabel,
} from "./timeframeSelectorModel";

export function CustomIntervalDialog({
  onClose,
  onAdd,
}: {
  onClose: () => void;
  onAdd: (timeframe: Timeframe) => void;
}) {
  const { language } = useI18n();
  const copy = (text: string) => timeframeMenuLabel(text, language);
  const [type, setType] = useState<CustomIntervalType>("minutes");
  const [interval, setInterval] = useState("");
  const [position, setPosition] = useState({ left: 16, top: 56 });
  const inputRef = useRef<HTMLInputElement>(null);
  const resolved = customIntervalToTimeframe(type, interval);

  useEffect(() => {
    // TradingView Desktop 3.4.1 opens a compact editor just below the interval
    // button instead of a centred dialog with a scrim (captured 2026-10-25).
    // Anchor to the toolbar control so the editor tracks the button, and clamp
    // it into the viewport on narrow windows.
    const anchor = document.querySelector('[data-toolbar-control="timeframes"]');
    const rect = anchor?.getBoundingClientRect();
    const width = 268;
    if (rect) {
      setPosition({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
        top: Math.max(8, Math.min(rect.bottom, window.innerHeight - 196)),
      });
    }
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const add = () => {
    if (!resolved) return;
    onAdd(resolved);
  };

  return createPortal(
    <div data-chart-ui className="fixed inset-0 z-900" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label={copy("Add custom interval")}
        className="absolute w-[268px] rounded-lg border border-terminal-border bg-terminal-raised p-3 text-[13px] text-ink shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
        style={position}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="grid grid-cols-[56px_minmax(0,1fr)] items-center gap-x-2 gap-y-2">
          <label htmlFor="custom-interval-type" className="text-ink-muted">
            {copy("Type")}
          </label>
          <select
            id="custom-interval-type"
            aria-label="Custom interval type"
            value={type}
            onChange={(event) => setType(event.target.value as CustomIntervalType)}
            className="h-8 w-full rounded-md border border-terminal-border bg-terminal-panel px-2 text-[13px] text-ink focus:border-brand focus:outline-hidden"
          >
            {CUSTOM_INTERVAL_TYPES.map((item) => (
              <option key={item} value={item}>
                {copy(item)}
              </option>
            ))}
          </select>

          <label htmlFor="custom-interval-value" className="text-ink-muted">
            {copy("Interval")}
          </label>
          <input
            ref={inputRef}
            id="custom-interval-value"
            aria-label="Custom interval value"
            value={interval}
            inputMode="numeric"
            onChange={(event) => {
              setInterval(event.target.value.replace(/[^\d]/g, ""));
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") add();
            }}
            className="h-8 w-full rounded-md border border-terminal-border bg-terminal-panel px-2 text-[13px] text-ink focus:border-brand focus:outline-hidden"
          />
        </div>

        <div className="mt-3 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-7 rounded-md border border-terminal-border px-3 text-[13px] text-ink transition-colors hover:bg-terminal-hover"
          >
            {copy("Cancel")}
          </button>
          <button
            type="button"
            disabled={!resolved}
            onClick={add}
            className="h-7 rounded-md bg-[#303030] px-3 text-[13px] font-medium text-white transition-colors hover:bg-[#444] disabled:cursor-default disabled:opacity-40"
          >
            {copy("Add")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
