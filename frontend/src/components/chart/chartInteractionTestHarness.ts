import type { IChartApi, IRange, LogicalRange, Time } from "lightweight-charts";
import type { ChartViewportController } from "./chartViewportController";
import { measureChartPaneMetrics } from "./chartPaneMetrics";
import {
  chartPriceScaleRawWidth,
  chartPriceScaleVisibleRange,
} from "./chartPriceScaleSide";

export interface ChartInteractionSnapshot {
  candleCount: number;
  firstCandleTime: number | null;
  lastCrosshairTime: number | null;
  paneBoxes: Array<{ x: number; y: number; width: number; height: number }>;
  paneMetrics: ReturnType<typeof measureChartPaneMetrics>;
  visibleTimeRange: IRange<Time> | null;
  actualLogicalRange: LogicalRange | null;
  viewport: ReturnType<ChartViewportController["snapshot"]>;
  barSpacing: number;
  maxBarSpacing: number;
  /** Baseline-anchor verification: first visible close vs overlay base value. */
  firstVisibleBarClose: number | null;
  baselineBaseValue: number | null;
  rightPriceScaleWidths: number[];
  /** Main-pane axis widths per side; the hidden side reports 0. */
  priceScaleWidths: { left: number; right: number };
  /** Non-null only while that scale owns at least one data source. */
  priceScaleVisibleRanges: {
    left: IRange<number> | null;
    right: IRange<number> | null;
  };
  /** Scale the main candle series is attached to; proves the axis really moved. */
  mainSeriesPriceScaleId: string | null;
  /** Live grid contract: proves the dotted/visible grid reached the chart. */
  gridLineOptions: {
    vertColor: string;
    horzColor: string;
    vertStyle: number;
    horzStyle: number;
    vertVisible: boolean;
    horzVisible: boolean;
  };
  /** Live crosshair contract: dashed by default, independent from the grid. */
  crosshairLineOptions: {
    vertStyle: number;
    horzStyle: number;
    /** Visibility follows the active drawing tool (Cross/Dot keep the lines). */
    vertVisible: boolean;
    horzVisible: boolean;
  };
  priceScaleRanges: Array<IRange<number> | null>;
  priceScaleAutoScale: boolean[];
  paneSeriesPointCounts: number[][];
}

declare global {
  interface Window {
    __chartInteractionTest?: {
      snapshot: () => ChartInteractionSnapshot;
      prependHistory: (count: number) => void;
      setBarSpacing: (barSpacing: number) => void;
      invalidateIndicatorHistory: () => void;
    };
  }
}

/** Development-only semantic surface used by Playwright interaction tests. */
export function installChartInteractionTestHarness({
  chart,
  viewport,
  candleCount,
  firstCandleTime,
  lastCrosshairTime,
  invalidateIndicatorHistory,
}: {
  chart: IChartApi;
  viewport: ChartViewportController;
  candleCount: () => number;
  firstCandleTime: () => number | null;
  lastCrosshairTime: () => number | null;
  invalidateIndicatorHistory: () => void;
}) {
  if (process.env.NODE_ENV === "production") return () => {};
  window.__chartInteractionTest = {
    snapshot: () => ({
      candleCount: candleCount(),
      firstCandleTime: firstCandleTime(),
      lastCrosshairTime: lastCrosshairTime(),
      paneBoxes: chart.panes().map((pane) => {
        const rect = pane.getHTMLElement()?.getBoundingClientRect();
        return rect
          ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
          : { x: 0, y: 0, width: 0, height: 0 };
      }),
      paneMetrics: measureChartPaneMetrics(chart),
      visibleTimeRange: chart.timeScale().getVisibleRange(),
      actualLogicalRange: chart.timeScale().getVisibleLogicalRange(),
      viewport: viewport.snapshot(),
      barSpacing: chart.timeScale().options().barSpacing,
      maxBarSpacing: chart.timeScale().options().maxBarSpacing,
      // Baseline-anchor verification: the close of the first visible bar and
      // the main-series overlay's current base value, so tests can assert that
      // the baseline anchors to the first visible close on mount.
      firstVisibleBarClose: (() => {
        const range = chart.timeScale().getVisibleLogicalRange();
        if (!range) return null;
        const main = chart.panes()[0]?.getSeries()[0];
        const data = main?.data() ?? [];
        const index = Math.max(0, Math.min(data.length - 1, Math.floor(range.from)));
        const bar = data[index] as { close?: number } | undefined;
        return bar && Number.isFinite(bar.close) ? (bar.close as number) : null;
      })(),
      baselineBaseValue: (() => {
        type WithBase = { baseValue?: { type: string; price: number } };
        const series = chart
          .panes()[0]
          ?.getSeries()
          .find((s) => (s.options() as WithBase).baseValue?.type === "price");
        const base = (series?.options() as WithBase | undefined)?.baseValue;
        return base ? base.price : null;
      })(),
      rightPriceScaleWidths: chart.panes().map((_pane, index) =>
        chart.priceScale("right", index).width()
      ),
      priceScaleWidths: {
        left: chartPriceScaleRawWidth(chart, "left", 0),
        right: chartPriceScaleRawWidth(chart, "right", 0),
      },
      priceScaleVisibleRanges: {
        left: chartPriceScaleVisibleRange(chart, "left", 0),
        right: chartPriceScaleVisibleRange(chart, "right", 0),
      },
      mainSeriesPriceScaleId:
        chart.panes()[0]?.getSeries()[0]?.options().priceScaleId ?? null,
      gridLineOptions: {
        vertColor: String(chart.options().grid.vertLines.color),
        horzColor: String(chart.options().grid.horzLines.color),
        vertStyle: Number(chart.options().grid.vertLines.style),
        horzStyle: Number(chart.options().grid.horzLines.style),
        vertVisible: Boolean(chart.options().grid.vertLines.visible),
        horzVisible: Boolean(chart.options().grid.horzLines.visible),
      },
      crosshairLineOptions: {
        vertStyle: Number(chart.options().crosshair.vertLine.style),
        horzStyle: Number(chart.options().crosshair.horzLine.style),
        vertVisible: Boolean(chart.options().crosshair.vertLine.visible),
        horzVisible: Boolean(chart.options().crosshair.horzLine.visible),
      },
      priceScaleRanges: chart.panes().map((_pane, index) =>
        chart.priceScale("right", index).getVisibleRange()
      ),
      priceScaleAutoScale: chart.panes().map((_pane, index) =>
        chart.priceScale("right", index).options().autoScale
      ),
      paneSeriesPointCounts: chart.panes().map((pane) =>
        pane.getSeries().map((series) => series.data().length)
      ),
    }),
    prependHistory: (count) => {
      window.dispatchEvent(new CustomEvent("chart-benchmark-prepend", {
        detail: { count },
      }));
    },
    setBarSpacing: (barSpacing) => {
      if (!Number.isFinite(barSpacing) || barSpacing <= 0) return;
      chart.timeScale().applyOptions({ barSpacing });
    },
    invalidateIndicatorHistory,
  };
  return () => {
    delete window.__chartInteractionTest;
  };
}
