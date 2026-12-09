"use client";

import { useRef, type MutableRefObject, type RefObject } from "react";
import type { IChartApi, ISeriesApi, LogicalRange } from "lightweight-charts";
import type { Candle, LoadMoreHistoryResult, Timeframe } from "@/types";
import type { IndicatorRuntimeContext } from "@/services/indicatorRuntimePolicy";
import type { IndicatorWritePoint } from "@/services/indicatorSeriesWritePlan";
import type { CandleViewport } from "@/services/candleViewport";
import type { ChartViewportController } from "../chartViewportController";
import type { IndicatorSeriesApi } from "../priceChartModel";

/** The async page-loader the chart calls when the viewport reaches the left edge. */
export type LoadMoreHistory = () =>
  | Promise<LoadMoreHistoryResult | void>
  | LoadMoreHistoryResult
  | void;

/**
 * Every mutable handle the chart runtime shares between its effects.
 *
 * This exists so the runtime can be split into focused hooks **without** growing
 * a thirty-parameter argument tunnel: each hook takes this one object and reads
 * only the fields it owns. Adding a handle later is a change here and nowhere
 * else.
 *
 * Layering rule for future work: a hook may read any field, but should only
 * *write* the fields in its own group (noted per group below). Cross-group writes
 * are how chart bugs happen — the viewport group in particular must stay the
 * only writer of `fitted`, `lastAutoFitLength`, `pendingMarketViewportReset` and
 * the replay viewport refs.
 */
export type ChartRuntimeRefs = {
  // --- DOM + core handles (owned by the instance/lifecycle group) -------------
  container: RefObject<HTMLDivElement | null>;
  chart: MutableRefObject<IChartApi | null>;
  viewport: MutableRefObject<ChartViewportController | null>;
  candleSeries: MutableRefObject<ISeriesApi<"Candlestick"> | null>;
  /** Value-less series that keeps the time axis and vertical grid painted across
   *  the right-offset whitespace, the way TradingView does. */
  timeScaleWhitespaceSeries: MutableRefObject<ISeriesApi<"Line"> | null>;
  timeScaleWhitespaceKey: MutableRefObject<string | null>;
  /** Which market the chart is currently bound to; guards late async callbacks. */
  activeMarketSeriesKey: MutableRefObject<string>;
  appliedMarketSeriesKey: MutableRefObject<string | null>;

  // --- frame scheduling ------------------------------------------------------
  bumpRaf: MutableRefObject<number | null>;
  candleAnimationRaf: MutableRefObject<number | null>;
  autoFitRaf: MutableRefObject<number | null>;
  replayViewportInitRaf: MutableRefObject<number | null>;
  historyPrependViewportRaf: MutableRefObject<number | null>;
  historyPrefetchTimer: MutableRefObject<number | null>;
  crosshairRaf: MutableRefObject<number | null>;

  // --- candle data -----------------------------------------------------------
  candles: MutableRefObject<Candle[]>;
  prevCandles: MutableRefObject<Candle[]>;
  candleByTime: MutableRefObject<Map<number, Candle>>;
  chartStyleSourceTimeByTime: MutableRefObject<Map<number, number>>;
  renderedLatestCandle: MutableRefObject<Candle | null>;
  renderedCandleCount: MutableRefObject<number>;

  // --- history paging --------------------------------------------------------
  loadMoreHistory: MutableRefObject<LoadMoreHistory | undefined>;
  loadMoreInFlight: MutableRefObject<boolean>;
  loadMoreGeneration: MutableRefObject<number>;
  lastLoadMoreFirstTime: MutableRefObject<number | null>;

  // --- indicator series bookkeeping -----------------------------------------
  indSeries: MutableRefObject<Map<string, IndicatorSeriesApi[]>>;
  indStructure: MutableRefObject<Map<string, string>>;
  indStyle: MutableRefObject<Map<string, string>>;
  indData: MutableRefObject<Map<string, IndicatorWritePoint[]>>;
  indVolumeCeiling: MutableRefObject<Map<string, number>>;
  indicatorRuntimeContext: MutableRefObject<IndicatorRuntimeContext>;
  indicatorViewport: MutableRefObject<CandleViewport | null>;

  // --- viewport bookkeeping --------------------------------------------------
  visibleLogicalRange: MutableRefObject<LogicalRange | null>;
  fitted: MutableRefObject<boolean>;
  lastAutoFitLength: MutableRefObject<number>;
  pendingMarketViewportReset: MutableRefObject<boolean>;
  initializedReplaySession: MutableRefObject<string | null>;
  activeReplaySession: MutableRefObject<string | null>;

  // --- presentation ----------------------------------------------------------
  prevTheme: MutableRefObject<string>;
  appliedTimeframe: MutableRefObject<Timeframe | null>;
  paneLayoutSignature: MutableRefObject<string>;
  derivedDataEnabled: MutableRefObject<boolean>;
  lastCrosshairTime: MutableRefObject<number | null>;
  pendingCrosshair: MutableRefObject<{
    value: { time: number; candle: Candle | null } | null;
    sourceActive: boolean;
  } | null>;
};

/**
 * Creates the runtime handle bag once per mounted chart.
 *
 * Deliberately a plain collection of refs with no effects: creation order and
 * scheduling stay with the caller, so the runtime can be built in tests without
 * a chart instance.
 */
export function useChartRuntimeRefs(): ChartRuntimeRefs {
  return {
    container: useRef<HTMLDivElement>(null),
    chart: useRef<IChartApi | null>(null),
    viewport: useRef<ChartViewportController | null>(null),
    candleSeries: useRef<ISeriesApi<"Candlestick"> | null>(null),
    timeScaleWhitespaceSeries: useRef<ISeriesApi<"Line"> | null>(null),
    timeScaleWhitespaceKey: useRef<string | null>(null),
    activeMarketSeriesKey: useRef(""),
    appliedMarketSeriesKey: useRef<string | null>(null),

    bumpRaf: useRef<number | null>(null),
    candleAnimationRaf: useRef<number | null>(null),
    autoFitRaf: useRef<number | null>(null),
    replayViewportInitRaf: useRef<number | null>(null),
    historyPrependViewportRaf: useRef<number | null>(null),
    historyPrefetchTimer: useRef<number | null>(null),
    crosshairRaf: useRef<number | null>(null),

    candles: useRef<Candle[]>([]),
    prevCandles: useRef<Candle[]>([]),
    candleByTime: useRef<Map<number, Candle>>(new Map()),
    chartStyleSourceTimeByTime: useRef<Map<number, number>>(new Map()),
    renderedLatestCandle: useRef<Candle | null>(null),
    renderedCandleCount: useRef(0),

    loadMoreHistory: useRef<LoadMoreHistory | undefined>(undefined),
    loadMoreInFlight: useRef(false),
    loadMoreGeneration: useRef(0),
    lastLoadMoreFirstTime: useRef<number | null>(null),

    indSeries: useRef<Map<string, IndicatorSeriesApi[]>>(new Map()),
    indStructure: useRef<Map<string, string>>(new Map()),
    indStyle: useRef<Map<string, string>>(new Map()),
    indData: useRef<Map<string, IndicatorWritePoint[]>>(new Map()),
    indVolumeCeiling: useRef<Map<string, number>>(new Map()),
    indicatorRuntimeContext: useRef<IndicatorRuntimeContext>({
      symbol: "",
      timeframe: "1m",
    }),
    indicatorViewport: useRef<CandleViewport | null>(null),

    visibleLogicalRange: useRef<LogicalRange | null>(null),
    fitted: useRef(false),
    lastAutoFitLength: useRef(0),
    pendingMarketViewportReset: useRef(true),
    initializedReplaySession: useRef<string | null>(null),
    activeReplaySession: useRef<string | null>(null),

    prevTheme: useRef(""),
    appliedTimeframe: useRef<Timeframe | null>(null),
    paneLayoutSignature: useRef(""),
    derivedDataEnabled: useRef(true),
    lastCrosshairTime: useRef<number | null>(null),
    pendingCrosshair: useRef<{
      value: { time: number; candle: Candle | null } | null;
      sourceActive: boolean;
    } | null>(null),
  };
}
