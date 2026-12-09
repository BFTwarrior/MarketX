"use client";

import type { AppLanguage } from "@/i18n/localization";
import type { Candle } from "@/types";
import type { IChartApi } from "lightweight-charts";
import {
  formatDateInput,
  formatUtcOffset,
  type ChartTimeZoneOption,
  type ElementAnchor,
} from "./chartTimeNavigation";
import { cn } from "@/utils/cn";

/**
 * Presentation model for the chart's date/time toolbar: the local popup state
 * shapes, the weekday table and dialog sizes, and the pure helpers that format
 * the clock, month titles, date inputs, menu placement, and timezone option text.
 *
 * Extracted from `ChartTimeToolbar.tsx` so that file holds the toolbar's state
 * and popup wiring, while "how a date is printed / where a menu lands" — the part
 * that needs no React — sits on its own.
 *
 * Rule for future work: pure functions and constants only. The one exception is
 * `clearChartCrosshair`, which needs the chart handle but touches no React state.
 */

export type GoToMarkerState = {
  id: number;
  time: number;
};
export type PendingGoToNavigation = {
  id: number;
  requestedTime: number;
  resolvedTime: number;
};

export type ShortcutTooltipState = {
  text: string;
  left: number;
  top: number;
};

export const WEEKDAYS_BY_LANG: Record<AppLanguage, string[]> = {
  zh: ["一", "二", "三", "四", "五", "六", "日"],
  "zh-TW": ["一", "二", "三", "四", "五", "六", "日"],
  ja: ["月", "火", "水", "木", "金", "土", "日"],
  vi: ["T2", "T3", "T4", "T5", "T6", "T7", "CN"],
  en: ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"],
};
export const GO_TO_DIALOG_SIZE = { width: 302, height: 478 };
export const TIME_ZONE_MENU_SIZE = { width: 250, height: 520 };

export function formatClock(date: Date, timeZone?: string, locale = "en-US"): string {
  const options: Intl.DateTimeFormatOptions = {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  };
  if (timeZone) options.timeZone = timeZone;
  return new Intl.DateTimeFormat(locale, options).format(date);
}

export function monthTitle(date: Date, locale = "en-US"): string {
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
  }).format(date);
}

export function monthFromDateInput(value: string): Date {
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(value);
  return match
    ? new Date(Number(match[1]), Number(match[2]) - 1, 1)
    : new Date();
}

export function defaultGoToDraft(candles: Candle[], timeZone?: string) {
  const fallback = Date.now();
  const endMs = (candles[candles.length - 1]?.time ?? Math.floor(fallback / 1000)) * 1000;
  const singleDate = formatDateInput(endMs, timeZone);
  return {
    singleDate,
    singleTime: "00:00",
    month: monthFromDateInput(singleDate),
  };
}

export function inputShell(className?: string) {
  return cn(
    "flex h-9 min-w-0 items-center rounded-xl border border-terminal-border-strong bg-terminal-panel px-2.5 text-[13px] font-semibold text-ink",
    "focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15",
    className,
  );
}

export function elementAnchorFromRect(rect: DOMRect): ElementAnchor {
  return {
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
  };
}

export function floatingMenuPosition(anchor: ElementAnchor, size: typeof TIME_ZONE_MENU_SIZE) {
  const gap = 8;
  const maxLeft = window.innerWidth - size.width - gap;
  const maxTop = window.innerHeight - size.height - gap;
  return {
    left: Math.min(Math.max(anchor.right - size.width, gap), Math.max(gap, maxLeft)),
    top: Math.min(
      Math.max(anchor.top - size.height - gap, gap),
      Math.max(gap, maxTop),
    ),
  };
}

export function timeZoneOptionText(option: ChartTimeZoneOption, date: Date): string {
  if (!option.timeZone) return option.label;
  if (option.id === "UTC") return option.label;
  return `(${formatUtcOffset(date, option.timeZone)}) ${option.label}`;
}

export function clearChartCrosshair(chart: IChartApi, clearStoreCrosshair: () => void) {
  clearStoreCrosshair();
  chart.clearCrosshairPosition();
  window.requestAnimationFrame(() => chart.clearCrosshairPosition());
}
