"use client";

import { useLayoutEffect, useRef, type MutableRefObject } from "react";
import {
  AreaSeries,
  BarSeries,
  BaselineSeries,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  LineType,
  type IChartApi,
  type ISeriesApi,
  type LogicalRange,
  type SeriesType,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Candle } from "@/types";
import type { ChartChartStyle } from "@/store/chartSettingsModel";
import { runStyleDataEffect } from "./runStyleDataEffect";
import { writeStyleSeriesData } from "./writeStyleSeriesData";
import { clearOverlayWhenCandlesEmpty } from "./clearEmptyOverlay";
import { HighLowSeries, HIGH_LOW_DEFAULTS } from "./customSeries/highLowSeries";
import { HlcAreaSeries, HLC_AREA_DEFAULTS } from "./customSeries/hlcAreaSeries";
import { KagiSeries, PointAndFigureSeries, RenkoSeries } from "./customSeries/nonTimePriceSeries";

import { heikinAshi, toGradientLine, withAlpha } from "./chartStyleTransforms";
import { lineStyleSeriesOptions } from "./lineStyleSeriesOptions";

import type { ChartRuntimeRefs } from "./chartRuntimeRefs";

/**
 * TradingView's "Chart style" switcher.
 *
 * Candlesticks, hollow candles, bars and Heikin Ashi are all OHLC renderings of
 * the same series; the line family plots the close. They are implemented with
 * an overlay series instead of swapping the main series type, because the main
 * candlestick series is also the anchor for price lines, the last-price marker
 * and every coordinate conversion in the app. Overlay styles therefore paint on
 * top and the candlestick series stays alive (with transparent colours) so lines
 * and hit-testing keep working.
 *
 * The overlay is reconciled against the *current* chart on every data write:
 * the chart is recreated when the settings or theme change, and a series cached
 * from the previous instance would silently stop painting.
 */

const TRANSPARENT = "rgba(0, 0, 0, 0)";
/** TradingView's measured line-gradient endpoints (low cyan → high magenta). */
const STYLE_LINE_GRADIENT_LOW = "#00bce5";
const STYLE_LINE_GRADIENT_HIGH = "#d500f9";

/**
 * TV's baseline fill: teal gradient denser at the TOP of the region (α ≈ 0.135)
 * easing to ≈ 0.07 at the base level; below the base no fill is painted.
 */
const BASELINE_TOP_FILL_AT_BASE = 0.07;
const BASELINE_TOP_FILL_AT_TOP = 0.135;
const BASELINE_BOTTOM_FILL = 0;

/**
 * Styles drawn by an overlay series. Everything else keeps the main
 * candlestick visible: `hollowCandles` restyles it in place, and the styles we
 * cannot render yet (membership-locked or engine-deferred, see
 * chartStyleCatalog) fall back to the plain candlestick instead of painting an
 * invisible chart.
 */
const OVERLAY_STYLES: ReadonlySet<ChartChartStyle> = new Set([
  "bars",
  "heikinAshi",
  "line",
  "lineWithMarkers",
  "stepLine",
  "area",
  "hlcArea",
  "baseline",
  "columns",
  "highLow",
  // Range bars use the main series as the coordinate and hit-testing anchor.
  "range",
  "lineBreak",
  "renko",
  "kagi",
  "pointAndFigure",
]);

export type PriceChartStyleDeps = {
  ready: boolean;
  candles: Candle[];
  style: ChartChartStyle;
  theme: "light" | "dark";
  upColor: string;
  downColor: string;
  lineColor: string;
  lineOpacity: number;
  rangeSize: number | null;
};

type StyleSeries = ISeriesApi<SeriesType>;

/** Handles the baseline base-anchor subscription needs from createSeries. */
type BaselineControl = {
  candlesForBase: { current: Candle[] };
  setUnsubscribe: (fn: (() => void) | null) => void;
  setApplyBase: (fn: (() => void) | null) => void;
};

function createSeries(
  chart: IChartApi,
  deps: PriceChartStyleDeps,
  firstClose: number,
  baseline: BaselineControl,
): StyleSeries | null {
  const common = {
    priceLineVisible: false,
    lastValueVisible: false,
    crosshairMarkerVisible: false,
  };
  switch (deps.style) {
    case "bars":
      // TV's American bars draws hairline bars; thinBars caps the bar width at 1px
      // instead of the full bar spacing.
      return chart.addSeries(BarSeries, {
        ...common,
        upColor: deps.upColor,
        downColor: deps.downColor,
        thinBars: true,
      });
    case "heikinAshi":
      return chart.addSeries(CandlestickSeries, {
        ...common,
        upColor: deps.upColor,
        downColor: deps.downColor,
        borderUpColor: deps.upColor,
        borderDownColor: deps.downColor,
        wickUpColor: deps.upColor,
        wickDownColor: deps.downColor,
      });
    case "lineBreak":
      return chart.addSeries(LineSeries, {
        ...common,
        color: deps.upColor,
        lineWidth: 1,
        lineType: LineType.WithSteps,
      });
    case "line":
      return chart.addSeries(LineSeries, {
        ...common,
        ...lineStyleSeriesOptions("line", deps.lineColor),
      });
    case "lineWithMarkers":
      // TradingView's line-with-markers stroke is configurable as one solid
      // colour; unlike the plain line it has no measured price-gradient stops.
      return chart.addSeries(LineSeries, {
        ...common,
        ...lineStyleSeriesOptions("lineWithMarkers", deps.lineColor),
      });
    case "stepLine":
      // TV's step line has its own measured magenta stroke; keep that fixed.
      return chart.addSeries(LineSeries, {
        ...common,
        ...lineStyleSeriesOptions("stepLine", deps.lineColor),
        lineType: LineType.WithSteps,
      });
    case "area":
      // The measured fill alpha ramp is stable; tint the stroke and both fills
      // from the appearance line colour so they remain one coherent style.
      return chart.addSeries(AreaSeries, {
        ...common,
        ...lineStyleSeriesOptions("area", deps.lineColor),
      });
    case "hlcArea":
      return chart.addCustomSeries(new HlcAreaSeries(), HLC_AREA_DEFAULTS);
    case "highLow":
      return chart.addCustomSeries(new HighLowSeries(), HIGH_LOW_DEFAULTS);
    case "renko":
      return chart.addCustomSeries(new RenkoSeries(), {
        ...common,
        upColor: deps.upColor,
        downColor: deps.downColor,
      });
    case "kagi":
      return chart.addCustomSeries(new KagiSeries(), {
        ...common,
        upColor: deps.upColor,
        downColor: deps.downColor,
      });
    case "pointAndFigure":
      return chart.addCustomSeries(new PointAndFigureSeries(), {
        ...common,
        upColor: deps.upColor,
        downColor: deps.downColor,
      });
    case "baseline": {
      // TV's baseline: teal gradient ABOVE the base, denser at the region top
      // and easing toward the base level; below the base only the red line
      // paints, no fill.
      const series = chart.addSeries(BaselineSeries, {
        ...common,
        baseValue: { type: "price", price: firstClose },
        topLineColor: deps.upColor,
        topFillColor1: withAlpha(deps.upColor, BASELINE_TOP_FILL_AT_BASE),
        topFillColor2: withAlpha(deps.upColor, BASELINE_TOP_FILL_AT_TOP),
        bottomLineColor: deps.downColor,
        bottomFillColor1: withAlpha(deps.downColor, BASELINE_BOTTOM_FILL),
        bottomFillColor2: withAlpha(deps.downColor, BASELINE_BOTTOM_FILL),
      });
      // TV re-anchors the base value to the FIRST VISIBLE bar's close on every
      // pan/zoom (its dashed base level moves with the viewport). Replicate by
      // tracking the visible logical range against the candle array.
      // TV re-anchors the base value to the FIRST VISIBLE bar's close. The
      // anchor must also apply once at install time: reading the already-set
      // visible range here covers a style mounted after the viewport was
      // positioned, where no further range-change event may fire.
      const applyBase = (range: LogicalRange | null) => {
        const candles = baseline.candlesForBase.current;
        if (!range || candles.length === 0) return;
        const first = Math.max(0, Math.min(candles.length - 1, Math.floor(range.from)));
        const candle = candles[first];
        if (candle) {
          series.applyOptions({ baseValue: { type: "price", price: candle.close } });
        }
      };
      applyBase(chart.timeScale().getVisibleLogicalRange());
      // LWC subscriptions return void — unsubscribe needs the same handler.
      const onRangeChange = (range: LogicalRange | null) => {
        applyBase(range);
      };
      chart.timeScale().subscribeVisibleLogicalRangeChange(onRangeChange);
      baseline.setUnsubscribe(() => {
        chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRangeChange);
      });
      baseline.setApplyBase(() => {
        applyBase(chart.timeScale().getVisibleLogicalRange());
      });
      return series;
    }
    case "columns":
      // TV's "Columns" scales the column tops to the visible price range and
      // ignores the zero baseline (measured pair-columns: bars stay mid-pane).
      // Exclude this overlay from autoscale — the transparent main candlestick
      // keeps driving the scale — so the base clips at the pane bottom exactly
      // like TV.
      return chart.addSeries(HistogramSeries, {
        ...common,
        autoscaleInfoProvider: () => null,
      });
    // TradingView Range bars use thin OHLC ticks rather than candle bodies.
    case "range":
      return chart.addSeries(BarSeries, {
        ...common,
        upColor: deps.upColor,
        downColor: deps.downColor,
        thinBars: true,
      });
    default:
      return null;
  }
}

/** Refs the overlay-series reconciliation writes back into the hook. */
type OverlaySeriesRefs = {
  series: MutableRefObject<StyleSeries | null>;
  seriesChart: MutableRefObject<IChartApi | null>;
  seriesKey: MutableRefObject<string | null>;
  dataSig: MutableRefObject<string | null>;
  baselineUnsub: MutableRefObject<(() => void) | null>;
  baselineApply: MutableRefObject<(() => void) | null>;
  candlesForBase: MutableRefObject<Candle[]>;
  sourceTime: MutableRefObject<Map<number, number>>;
};

/**
 * Reconciles the overlay series against the chart instance in hand and returns
 * the one to paint on, or null when the current style needs no overlay.
 *
 * Only the series *identity* is keyed: style, colours and chart instance. Data
 * writes must run on every candle change, otherwise a style applied before the
 * first data load never receives its series data (observed as a blank chart for
 * the bars overlay). The data write therefore stays outside this function, so a
 * candle change on an already reconciled series still reaches the writer.
 */
function syncOverlaySeries(
  chart: IChartApi,
  deps: PriceChartStyleDeps,
  isOverlay: boolean,
  refs: OverlaySeriesRefs,
): StyleSeries | null {
  const wantKey = isOverlay
    ? `${deps.style}:${deps.upColor}:${deps.downColor}:${deps.lineColor}`
    : null;
  const stale = refs.seriesChart.current !== chart;
  if (wantKey !== refs.seriesKey.current || stale) {
    refs.sourceTime.current.clear();
    if (refs.series.current && !stale) {
      chart.removeSeries(refs.series.current);
    }
    refs.series.current = null;
    refs.seriesChart.current = chart;
    refs.seriesKey.current = wantKey;
    refs.dataSig.current = null;
    if (refs.baselineUnsub.current) {
      refs.baselineUnsub.current();
      refs.baselineUnsub.current = null;
    }
    refs.baselineApply.current = null;
    if (wantKey) {
      refs.series.current = createSeries(
        chart,
        deps,
        deps.candles[0]?.close ?? 0,
        {
          candlesForBase: refs.candlesForBase,
          setUnsubscribe: (unsubscribe) => { refs.baselineUnsub.current = unsubscribe; },
          setApplyBase: (applyBase) => { refs.baselineApply.current = applyBase; },
        },
      );
    }
  }
  return refs.series.current;
}

export function useChartChartStyle(rt: ChartRuntimeRefs, deps: PriceChartStyleDeps): void {
  const seriesRef = useRef<StyleSeries | null>(null);
  const seriesChartRef = useRef<IChartApi | null>(null);
  const seriesKeyRef = useRef<string | null>(null);
  const dataSigRef = useRef<string | null>(null);
  const baselineUnsubRef = useRef<(() => void) | null>(null);
  const baselineApplyRef = useRef<(() => void) | null>(null);
  const candlesForBaseRef = useRef<Candle[]>([]);

  const isOverlay = OVERLAY_STYLES.has(deps.style);
  const chartRef = rt.chart;
  const candleSeriesRef = rt.candleSeries;
  const sourceTimeRef = rt.chartStyleSourceTimeByTime;

  useLayoutEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    if (!deps.ready || !chart || !candleSeries) return;

    // Main-series paint options (transparent for overlays, hollow for hollow
    // candles) are owned by applyChartSettingsToChart in the presentation
    // layer — the single writer. This hook only manages the overlay series.

    syncOverlaySeries(chart, deps, isOverlay, {
      series: seriesRef,
      seriesChart: seriesChartRef,
      seriesKey: seriesKeyRef,
      dataSig: dataSigRef,
      baselineUnsub: baselineUnsubRef,
      baselineApply: baselineApplyRef,
      candlesForBase: candlesForBaseRef,
      sourceTime: sourceTimeRef,
    });

    const series = seriesRef.current;
    if (!series || !isOverlay) {
      if (!isOverlay) sourceTimeRef.current.clear();
      return;
    }
    if (clearOverlayWhenCandlesEmpty(series, deps.candles.length)) {
      sourceTimeRef.current.clear();
      dataSigRef.current = null;
      return;
    }
    // The baseline base anchor reads the candle array from the viewport
    // subscription, so refresh that view and re-sync the anchor on every effect
    // pass; the data writer itself remains signature-gated.
    runStyleDataEffect({
      candles: deps.candles,
      candlesForBaseRef,
      baselineApply: baselineApplyRef.current,
      dataSigRef: dataSigRef,
      sourceTimeRef,
      write: (sourceTime) => writeStyleSeriesData({
        chart,
        series,
        style: deps.style,
        candles: deps.candles,
        upColor: deps.upColor,
        downColor: deps.downColor,
        rangeSize: deps.rangeSize,
        sourceTime,
      }),
    });
  }, [
    deps.ready,
    deps.candles,
    deps.style,
    deps.theme,
    deps.upColor,
    deps.downColor,
    deps.lineColor,
    deps.lineOpacity,
    deps.rangeSize,
    isOverlay,
    chartRef,
    candleSeriesRef,
    sourceTimeRef,
    deps,
  ]);

  // TradingView recalculates line colours against the visible price range as
  // the user pans or zooms. Keep the line's per-point colours in sync without
  // changing its OHLC source data or the chart's viewport.
  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (!deps.ready || deps.style !== "line" || !chart) return;
    const applyGradient = () => {
      const series = seriesRef.current;
      if (!series || seriesChartRef.current !== chart) return;
      const range = chart.timeScale().getVisibleLogicalRange();
      if (!range) return;
      series.setData(toGradientLine(
        deps.candles,
        range.from,
        range.to,
        STYLE_LINE_GRADIENT_LOW,
        STYLE_LINE_GRADIENT_HIGH,
      ));
    };
    applyGradient();
    chart.timeScale().subscribeVisibleLogicalRangeChange(applyGradient);
    return () => chart.timeScale().unsubscribeVisibleLogicalRangeChange(applyGradient);
  }, [deps.ready, deps.style, deps.candles, deps.theme, chartRef]);

  useLayoutEffect(() => {
    return () => {
      const chart = seriesChartRef.current;
      if (chart && seriesRef.current) {
        chart.removeSeries(seriesRef.current);
      }
      seriesRef.current = null;
      seriesChartRef.current = null;
      seriesKeyRef.current = null;
      dataSigRef.current = null;
      if (baselineUnsubRef.current) {
        baselineUnsubRef.current();
        baselineUnsubRef.current = null;
      }
      baselineApplyRef.current = null;
    };
  }, []);
}
