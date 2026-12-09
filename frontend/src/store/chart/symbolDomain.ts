"use client";

import { atom } from "jotai";
import {
  CHART_TIME_ZONE_STORAGE_KEY,
  EXCHANGE_TIME_ZONE_ID,
  isSupportedChartTimeZone,
  type ChartTimeZoneId,
} from "@/components/chart/chartTimeNavigation";
import { selectDrawingsForSyncContext } from "@/components/chart/drawing/persistence/drawingSyncScope";
import { normalizeChartSymbol } from "@/services/chartSettingsPersistence";
import { ensureSymbolTickSize } from "@/services/market-data/binanceSymbolMetadata";
import { localStore } from "@/services/storage";
import { isRecord } from "@/utils/isRecord";
import { backendSessionAtom } from "@/store/authStore";
import {
  candlesAtom,
  chartTimeZoneAtom,
  crosshairAtom,
  drawingsAtom,
  loadingAtom,
  resolvedChartTimeZoneAtom,
  selectedDrawingIdAtom,
  selectedDrawingIdsAtom,
  symbolAtom,
  timeframeAtom,
} from "@/store/chart/chartAtoms";
import {
  CURRENT_SYMBOL_KEY,
  CURRENT_SYMBOL_PENDING_KEY,
  drawingsKey,
  queueChartSettings,
  syncContext,
} from "@/store/chart/chartKernel";
import {
  decodeDrawingsAtBoundary,
  drawingLoadGuard,
} from "@/store/chart/drawingPersistence";
import { writeStoredChartTimeframe } from "@/store/chart/timeframePersistence";
import { loadDrawingsForSymbolAtom } from "@/store/chartStore";
import {
  type Candle,
  type Timeframe,
} from "@/types/market";

/**
 * The chart's market/view identity: which symbol, timeframe and timezone the
 * canvas is showing, plus the raw candle buffer and its loading flag.
 *
 * Split out of `chartStore.ts` so the "what is on screen" state is separate from
 * the drawing and indicator domains that consume it.
 */

export function normalizeChartTimeZone(value: unknown): ChartTimeZoneId {
  return typeof value === "string" && isSupportedChartTimeZone(value)
    ? value
    : EXCHANGE_TIME_ZONE_ID;
}

export function readStoredChartTimeZone(): ChartTimeZoneId {
  if (typeof window === "undefined") return EXCHANGE_TIME_ZONE_ID;
  const raw = window.localStorage.getItem(CHART_TIME_ZONE_STORAGE_KEY);
  if (!raw) return EXCHANGE_TIME_ZONE_ID;
  try {
    return normalizeChartTimeZone(JSON.parse(raw));
  } catch {
    // Migrate the legacy value, which was stored as an unquoted raw string.
    return normalizeChartTimeZone(raw);
  }
}

export const setSymbolAtom = atom(null, (_get, set, symbol: string) => {
  symbol = normalizeChartSymbol(symbol);
  if (!symbol || symbol === _get(symbolAtom)) return;
  // Resolve Binance spot display precision before the first candle paints, so
  // the axis never flashes a fallback precision for small-priced symbols.
  void ensureSymbolTickSize(symbol);
  drawingLoadGuard.cancel();
  set(symbolAtom, symbol);
  localStore.set(CURRENT_SYMBOL_KEY, symbol);
  if (_get(backendSessionAtom)) {
    localStore.set(CURRENT_SYMBOL_PENDING_KEY, true);
  }
  queueChartSettings(_get, set, { symbol });
  set(crosshairAtom, null);
  set(candlesAtom, []);
  set(loadingAtom, true);
  const registry = decodeDrawingsAtBoundary(
    symbol,
    localStore.get<unknown>(drawingsKey(symbol), []),
    "local",
  );
  set(drawingsAtom, selectDrawingsForSyncContext(registry, syncContext(_get, symbol)));
  void set(loadDrawingsForSymbolAtom, symbol);
  set(selectedDrawingIdAtom, null);
  set(selectedDrawingIdsAtom, new Set());
});

export const setTimeframeAtom = atom(
  null,
  (_get, set, timeframe: Timeframe) => {
    if (timeframe === _get(timeframeAtom)) return;
    set(timeframeAtom, timeframe);
    set(crosshairAtom, null);
    set(candlesAtom, []);
    set(loadingAtom, true);
    // Persist here, at the single choke point every timeframe change flows
    // through, so a reload restarts on the timeframe the user actually chose.
    writeStoredChartTimeframe(timeframe);
  },
);

export const setChartTimeZoneAtom = atom(
  null,
  (_get, set, value: ChartTimeZoneId) => {
    const timeZone = normalizeChartTimeZone(value);
    set(chartTimeZoneAtom, timeZone);
    set(
      resolvedChartTimeZoneAtom,
      timeZone === EXCHANGE_TIME_ZONE_ID ? "UTC" : timeZone,
    );
    localStore.set(CHART_TIME_ZONE_STORAGE_KEY, timeZone);
    queueChartSettings(_get, set, { timeZone });
  },
);

export const setCandlesAtom = atom(null, (_get, set, candles: Candle[]) => {
  if (_get(candlesAtom) === candles) {
    if (_get(loadingAtom)) set(loadingAtom, false);
    return;
  }
  set(candlesAtom, candles);
  set(loadingAtom, false);
});

export const setLoadingAtom = atom(null, (_get, set, loading: boolean) => {
  set(loadingAtom, loading);
});
