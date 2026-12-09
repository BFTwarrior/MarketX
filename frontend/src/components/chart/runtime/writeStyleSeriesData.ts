import type {
  HistogramData,
  IChartApi,
  ISeriesApi,
  LineData,
  SeriesType,
  UTCTimestamp,
} from "lightweight-charts";
import type { MutableRefObject } from "react";

import type { Candle } from "@/types";
import type { ChartChartStyle } from "@/store/chartSettingsModel";

import { heikinAshi, toCandles, toGradientLine, toLine, withAlpha } from "./chartStyleTransforms";
import { toHlcAreaData } from "./customSeries/hlcAreaSeries";
import { toHighLowData } from "./customSeries/highLowSeries";
import {
  buildKagiStyleData,
  buildLineBreakStepData,
  buildLineBreakStyleData,
  buildPointAndFigureStyleData,
  buildRangeStyleData,
  buildRenkoStyleData,
} from "./nonTimeStyleProjection";

/** TradingView's measured line-gradient endpoints (low cyan → high magenta). */
const STYLE_LINE_GRADIENT_LOW = "#00bce5";
const STYLE_LINE_GRADIENT_HIGH = "#d500f9";
/** Column fill opacity, solved from TV's column core pixels (α ≈ 0.50-0.53). */
const COLUMN_FILL_ALPHA = 0.5;

export type StyleDataWriteContext = {
  chart: IChartApi;
  series: ISeriesApi<SeriesType>;
  style: ChartChartStyle;
  candles: Candle[];
  upColor: string;
  downColor: string;
  rangeSize: number | null;
  sourceTime: MutableRefObject<Map<number, number>>;
};

type StyleDataWriter = (ctx: StyleDataWriteContext) => void;

const writeColumns: StyleDataWriter = ({ series, candles, upColor, downColor }) => {
  // TV's columns composite at ~50% alpha over the background (solved from the
  // live column cores: bear α≈0.51, bull α≈0.50), so match that here.
  const data: HistogramData<UTCTimestamp>[] = candles.map((c) => ({
    time: c.time as UTCTimestamp,
    value: c.close,
    color: withAlpha(c.close >= c.open ? upColor : downColor, COLUMN_FILL_ALPHA),
  }));
  series.setData(data);
};

const writeRange: StyleDataWriter = ({ series, candles, rangeSize }) => {
  // No range size or no completed bars: clear the overlay instead of painting a
  // phantom element.
  const projected = rangeSize == null ? null : buildRangeStyleData(candles, rangeSize);
  if (!projected || projected.length === 0) {
    series.setData([]);
    return;
  }
  // Slots are already unique and strictly increasing, so the series accepts
  // them; the cast only narrows the plain number to UTCTimestamp.
  series.setData(projected.map((bar) => ({ ...bar, time: bar.time as UTCTimestamp })));
};

const writeLineBreak: StyleDataWriter = ({ series, candles, upColor, downColor, sourceTime }) => {
  const projected = buildLineBreakStyleData(candles);
  if (projected.length === 0) {
    sourceTime.current = new Map();
    series.setData([]);
    return;
  }
  const stepData = buildLineBreakStepData(projected, upColor, downColor);
  const points: LineData<UTCTimestamp>[] = stepData.map((point) => ({
    time: point.time as UTCTimestamp,
    value: point.value,
    color: point.color,
  }));
  sourceTime.current = new Map(stepData.map((point) => [point.time, point.sourceTime]));
  series.setData(points);
};

const writeRenko: StyleDataWriter = ({ series, candles, sourceTime }) => {
  // TradingView documents ATR(14) as the Renko ATR-size default. The module uses
  // the documented Close source until source selection is exposed in the UI.
  const projected = buildRenkoStyleData(candles, {
    brickSizeType: "atr",
    brickSize: 14,
    useHighLow: false,
  });
  sourceTime.current = new Map(projected.map((brick) => [brick.time, brick.sourceTime]));
  series.setData(projected.map((brick) => ({
    ...brick,
    time: brick.time as UTCTimestamp,
  })) as never);
};

const writeKagi: StyleDataWriter = ({ series, candles, sourceTime }) => {
  // TradingView documents ATR(14) as the Kagi ATR-size default.
  const projected = buildKagiStyleData(candles, {
    reversalType: "atr",
    atrLength: 14,
  });
  sourceTime.current = new Map(projected.map((point) => [point.time, point.sourceTime]));
  series.setData(projected.map((point) => ({
    ...point,
    time: point.time as UTCTimestamp,
  })) as never);
};

const writePointAndFigure: StyleDataWriter = ({ series, candles, sourceTime }) => {
  const projected = buildPointAndFigureStyleData(candles, {
    boxSizeType: "atr",
    boxSize: 14,
    reversal: 3,
  });
  sourceTime.current = new Map(projected.map((column) => [column.time, column.sourceTime]));
  series.setData(projected.map((column) => ({
    ...column,
    time: column.time as UTCTimestamp,
  })) as never);
};

/** The line style is the only one whose colours depend on the visible window. */
const writeLine: StyleDataWriter = ({ chart, series, candles }) => {
  const range = chart.timeScale().getVisibleLogicalRange();
  series.setData(toGradientLine(
    candles,
    range?.from ?? 0,
    range?.to ?? candles.length - 1,
    STYLE_LINE_GRADIENT_LOW,
    STYLE_LINE_GRADIENT_HIGH,
  ));
};

const writePlainLine: StyleDataWriter = ({ series, candles }) => {
  series.setData(toLine(candles));
};

/**
 * A style that must never reach this writer. Reaching it means the caller's
 * overlay decision disagreed with this table, so fail loudly instead of painting
 * a plausible-looking wrong series.
 */
function unreachable(style: ChartChartStyle): StyleDataWriter {
  return () => {
    throw new Error(`overlay writer must not run for main-series style "${style}"`);
  };
}

/**
 * One writer per style. The mapped type keeps this exhaustive at compile time:
 * adding a style to CHART_CHART_STYLES without deciding how it paints fails the
 * build instead of silently falling through to a default branch.
 */
const SERIES_DATA_WRITERS: { readonly [K in ChartChartStyle]: StyleDataWriter } = {
  bars: ({ series, candles }) => series.setData(toCandles(candles)),
  heikinAshi: ({ series, candles }) => series.setData(heikinAshi(candles)),
  columns: writeColumns,
  hlcArea: ({ series, candles }) => series.setData(candles.map(toHlcAreaData)),
  highLow: ({ series, candles }) => series.setData(candles.map(toHighLowData)),
  range: writeRange,
  lineBreak: writeLineBreak,
  renko: writeRenko,
  kagi: writeKagi,
  pointAndFigure: writePointAndFigure,
  line: writeLine,
  lineWithMarkers: writePlainLine,
  stepLine: writePlainLine,
  area: writePlainLine,
  baseline: writePlainLine,
  // Painted by the main candlestick series (effectiveCandleOptions owns the
  // colours), so an overlay write here would be a second, conflicting writer.
  candles: unreachable("candles"),
  hollowCandles: unreachable("hollowCandles"),
  // Membership-locked in the catalogue: selectable only once the engine ships,
  // which is why no overlay may paint for them yet.
  volumeCandles: unreachable("volumeCandles"),
  volumeFootprint: unreachable("volumeFootprint"),
  timePriceOpportunity: unreachable("timePriceOpportunity"),
  sessionVolumeProfile: unreachable("sessionVolumeProfile"),
};

/** Writes the overlay series data for one chart style. Callers gate on the data signature. */
export function writeStyleSeriesData(ctx: StyleDataWriteContext): void {
  SERIES_DATA_WRITERS[ctx.style](ctx);
}
