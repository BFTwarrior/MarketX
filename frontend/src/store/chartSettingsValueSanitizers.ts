import { isRecord } from "@/utils/isRecord";
import type { ChartPrecision, ColorPair } from "./chartSettingsTypes";

const HEX_COLOR = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
const RGB_COLOR = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*((?:\d+(?:\.\d*)?|\.\d+))\s*)?\)$/i;

export function colorOr(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (HEX_COLOR.test(trimmed)) return trimmed;

  const rgb = RGB_COLOR.exec(trimmed);
  if (!rgb) return fallback;
  const channels = rgb.slice(1, 4).map(Number);
  const alpha = rgb[4] === undefined ? 1 : Number(rgb[4]);
  if (
    channels.some((channel) => !Number.isFinite(channel)) ||
    !Number.isFinite(alpha) ||
    alpha < 0 ||
    alpha > 1
  ) {
    return fallback;
  }
  return trimmed;
}

export function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function numberOr(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function enumOr<T extends string>(value: unknown, fallback: T, values: readonly T[]): T {
  return typeof value === "string" && values.includes(value as T) ? (value as T) : fallback;
}

const FRACTION_PRECISIONS = ["1/2", "1/4", "1/8", "1/16", "1/32", "1/64", "1/128", "1/320"] as const;

export function precisionOr(value: unknown, fallback: ChartPrecision): ChartPrecision {
  if (value === "default" || (typeof value === "string" && FRACTION_PRECISIONS.includes(value as (typeof FRACTION_PRECISIONS)[number]))) {
    return value as ChartPrecision;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.min(15, value));
  }
  return fallback;
}

export function timeZoneOr(value: unknown, fallback: string): string {
  if (typeof value !== "string" || !value.trim()) return fallback;
  const timeZone = value.trim();
  if (timeZone === "exchange") return timeZone;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return timeZone;
  } catch {
    return fallback;
  }
}

export function pairFrom(value: unknown, fallback: ColorPair): ColorPair {
  const pair = isRecord(value) ? value : {};
  return {
    up: colorOr(pair.up, fallback.up),
    down: colorOr(pair.down, fallback.down),
  };
}
