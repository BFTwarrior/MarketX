"use client";

import { localStore } from "@/services/storage";
import { isTimeframe, type Timeframe } from "@/types/timeframe";

/**
 * Persistence for the chart's selected timeframe.
 *
 * This module exists so `chartAtoms.ts` can start on the user's stored timeframe
 * without either of them importing the other:
 *
 * - `chartAtoms.ts` is a declaration-only module and may not touch storage.
 * - `chartKernel.ts` already imports `chartAtoms.ts`, so importing it back from
 *   `chartAtoms.ts` would create an evaluation cycle that leaves the atom's
 *   initial value `undefined` depending on which module loads first (and throws
 *   a temporal-dead-zone error under ESM).
 *
 * The dependency direction here is deliberately one-way and storage-only:
 * `chartAtoms.ts -> timeframePersistence.ts <- symbolDomain.ts`.
 */

/**
 * Storage key for the persisted timeframe.
 *
 * Follows the `marketlens.<domain>.<name>.v<n>` convention so the key can join a
 * central storage registry later without a second migration.
 */
export const CURRENT_TIMEFRAME_KEY = "marketlens.chart.timeframe.v1";

/**
 * The timeframe a fresh chart falls back to.
 *
 * A user requirement fixes the default market view at BTCUSDT on the daily
 * chart, but the shared fallback stays at the historical 15m so an untouched
 * profile keeps its current behavior; the daily view is the persisted value, not
 * a hardcoded initial one.
 */
export const FALLBACK_TIMEFRAME: Timeframe = "15m";

/** Returns the timeframe when `value` is a well-formed timeframe, else `null`. */
export function normalizeChartTimeframe(value: unknown): Timeframe | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return isTimeframe(trimmed) ? trimmed : null;
}

/**
 * Reads the persisted timeframe, or `null` when nothing usable is stored.
 *
 * Values are written as JSON, but a raw unquoted string is also accepted because
 * hand-edited storage and older builds may contain one.
 */
export function readStoredChartTimeframe(): Timeframe | null {
  if (typeof window === "undefined") return null;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(CURRENT_TIMEFRAME_KEY);
  } catch {
    // Storage can throw when access is denied (private mode, blocked cookies).
    return null;
  }
  if (!raw) return null;
  try {
    return normalizeChartTimeframe(JSON.parse(raw));
  } catch {
    return normalizeChartTimeframe(raw);
  }
}

/**
 * The value the timeframe atom starts on: the persisted selection, else the
 * documented fallback. A corrupt or retired value must never blank the chart, so
 * every invalid case degrades to `FALLBACK_TIMEFRAME` instead of throwing.
 */
export function resolveInitialChartTimeframe(): Timeframe {
  return readStoredChartTimeframe() ?? FALLBACK_TIMEFRAME;
}

/** Persists the timeframe the user just selected. Best-effort by design. */
export function writeStoredChartTimeframe(timeframe: Timeframe): void {
  try {
    localStore.set(CURRENT_TIMEFRAME_KEY, timeframe);
  } catch {
    // A failed write must not break the chart; the next selection retries.
  }
}

/**
 * Drops the persisted timeframe.
 *
 * NOT WIRED UP YET: nothing calls this. It is reserved for a future "reset chart
 * settings" flow and currently only exists so that flow has one obvious place to
 * call. Do not assume the timeframe is actually resurrected or cleared by any
 * existing menu item: as of today no user-facing action invokes this, so the key
 * survives every reset path currently implemented.
 */
export function clearStoredChartTimeframe(): void {
  try {
    localStore.remove(CURRENT_TIMEFRAME_KEY);
  } catch {
    // Removing an absent key is not an error we need to surface.
  }
}
