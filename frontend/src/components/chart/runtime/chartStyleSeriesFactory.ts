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
} from "lightweight-charts";
import type { Candle } from "@/types";
import type { ChartChartStyle } from "@/store/chartSettingsModel";
import { HighLowSeries, HIGH_LOW_DEFAULTS } from "./customSeries/highLowSeries";
import { HlcAreaSeries, HLC_AREA_DEFAULTS } from "./customSeries/hlcAreaSeries";
import { KagiSeries, PointAndFigureSeries, RenkoSeries } from "./customSeries/nonTimePriceSeries";
import { lineStyleSeriesOptions } from "./lineStyleSeriesOptions";
import { withAlpha } from "./chartStyleTransforms";

export type ChartStyleSeries = ISeriesApi<SeriesType>;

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

type BaselineControl = {
  candlesForBase: { current: Candle[] };
  setUnsubscribe: (fn: (() => void) | null) => void;
  setApplyBase: (fn: (() => void) | null) => void;
};

const BASELINE_TOP_FILL_AT_BASE = 0.07;
const BASELINE_TOP_FILL_AT_TOP = 0.135;
const BASELINE_BOTTOM_FILL = 0;

function createBaselineSeries(
  chart: IChartApi,
  deps: PriceChartStyleDeps,
  firstClose: number,
  baseline: BaselineControl,
): ChartStyleSeries {
  const series = chart.addSeries(BaselineSeries, {
    priceLineVisible: false,
    lastValueVisible: false,
    crosshairMarkerVisible: false,
    baseValue: { type: "price", price: firstClose },
    topLineColor: deps.upColor,
    topFillColor1: withAlpha(deps.upColor, BASELINE_TOP_FILL_AT_BASE),
    topFillColor2: withAlpha(deps.upColor, BASELINE_TOP_FILL_AT_TOP),
    bottomLineColor: deps.downColor,
    bottomFillColor1: withAlpha(deps.downColor, BASELINE_BOTTOM_FILL),
    bottomFillColor2: withAlpha(deps.downColor, BASELINE_BOTTOM_FILL),
  });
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

export function createChartStyleSeries(
  chart: IChartApi,
  deps: PriceChartStyleDeps,
  firstClose: number,
  baseline: BaselineControl,
): ChartStyleSeries | null {
  const common = {
    priceLineVisible: false,
    lastValueVisible: false,
    crosshairMarkerVisible: false,
  };
  switch (deps.style) {
    case "bars":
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
      return chart.addSeries(LineSeries, {
        ...common,
        ...lineStyleSeriesOptions("lineWithMarkers", deps.lineColor),
      });
    case "stepLine":
      return chart.addSeries(LineSeries, {
        ...common,
        ...lineStyleSeriesOptions("stepLine", deps.lineColor),
        lineType: LineType.WithSteps,
      });
    case "area":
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
    case "baseline":
      return createBaselineSeries(chart, deps, firstClose, baseline);
    case "columns":
      return chart.addSeries(HistogramSeries, {
        ...common,
        autoscaleInfoProvider: () => null,
      });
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
