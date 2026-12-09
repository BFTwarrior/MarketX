import type { Candle } from "../../../../types";
import type {
  CustomSeriesOptions,
  CustomSeriesPricePlotValues,
  CustomSeriesWhitespaceData,
  ICustomSeriesPaneRenderer,
  ICustomSeriesPaneView,
  PaneRendererCustomData,
  PriceToCoordinateConverter,
  UTCTimestamp,
} from "lightweight-charts";

type CustomCanvasTarget2D = Parameters<ICustomSeriesPaneRenderer["draw"]>[0];
import {
  BASE_CUSTOM_SERIES_OPTIONS,
  hlcPriceValueBuilder,
  isHlcBarWhitespace,
  resolveSeriesColor,
  resolveVisibleBounds,
  type HlcBarData,
} from "./shared";

export type HlcAreaData = HlcBarData;

export interface HlcAreaSeriesOptions extends CustomSeriesOptions {
  highLineColor: string;
  lowLineColor: string;
  closeLineColor: string;
  areaTopFillColor: string;
  areaBottomFillColor: string;
  highLineWidth: number;
  lowLineWidth: number;
  closeLineWidth: number;
}

/**
 * TradingView HLC Area palette verified against live reference rendering:
 * cyan high (#00bcd4), blue close (#2962ff), pink-red low (#e91e63),
 * and 25% alpha band fills between high-close and close-low.
 */
export const HLC_AREA_DEFAULTS: HlcAreaSeriesOptions = {
  ...BASE_CUSTOM_SERIES_OPTIONS,
  color: "#2962ff",
  highLineColor: "#00bcd4",
  lowLineColor: "#e91e63",
  closeLineColor: "#2962ff",
  areaTopFillColor: "rgba(0, 188, 212, 0.25)",
  areaBottomFillColor: "rgba(233, 30, 99, 0.25)",
  highLineWidth: 2,
  lowLineWidth: 2,
  closeLineWidth: 2,
};

interface HlcScreenPoint {
  x: number;
  highY: number;
  lowY: number;
  closeY: number;
}

type HlcYKey = "highY" | "lowY" | "closeY";

/** Converts an OHLC candle to lightweight-charts custom series HLC Area data. */
export function toHlcAreaData(candle: Candle): HlcAreaData {
  return {
    time: candle.time as UTCTimestamp,
    high: candle.high,
    low: candle.low,
    close: candle.close,
  };
}

function collectPointRuns(
  data: PaneRendererCustomData<UTCTimestamp, HlcAreaData>,
  priceConverter: PriceToCoordinateConverter,
): HlcScreenPoint[][] {
  const bounds = resolveVisibleBounds(data.bars.length, data.visibleRange, 1);
  if (!bounds) {
    return [];
  }

  const runs: HlcScreenPoint[][] = [];
  let currentRun: HlcScreenPoint[] = [];

  for (let i = bounds.from; i < bounds.to; i += 1) {
    const bar = data.bars[i];
    const highY = priceConverter(bar.originalData.high);
    const lowY = priceConverter(bar.originalData.low);
    const closeY = priceConverter(bar.originalData.close);

    if (
      !Number.isFinite(bar.x) ||
      highY === null ||
      lowY === null ||
      closeY === null ||
      !Number.isFinite(highY) ||
      !Number.isFinite(lowY) ||
      !Number.isFinite(closeY)
    ) {
      if (currentRun.length > 0) {
        runs.push(currentRun);
        currentRun = [];
      }
      continue;
    }

    currentRun.push({ x: bar.x, highY, lowY, closeY });
  }

  if (currentRun.length > 0) {
    runs.push(currentRun);
  }

  return runs;
}

function fillBandPolygon(
  ctx: CanvasRenderingContext2D,
  points: readonly HlcScreenPoint[],
  upperKey: HlcYKey,
  lowerKey: HlcYKey,
  fillStyle: string,
): void {
  if (points.length < 2) {
    return;
  }

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0][upperKey]);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i].x, points[i][upperKey]);
  }
  for (let i = points.length - 1; i >= 0; i -= 1) {
    ctx.lineTo(points[i].x, points[i][lowerKey]);
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
}

function strokePolyline(
  ctx: CanvasRenderingContext2D,
  points: readonly HlcScreenPoint[],
  yKey: HlcYKey,
  strokeStyle: string,
  lineWidth: number,
): void {
  if (points.length < 2 || !Number.isFinite(lineWidth) || lineWidth <= 0) {
    return;
  }

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0][yKey]);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i].x, points[i][yKey]);
  }
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
}

function strokeHorizontalTick(
  ctx: CanvasRenderingContext2D,
  x: number,
  halfWidth: number,
  y: number,
  strokeStyle: string,
  lineWidth: number,
): void {
  if (!Number.isFinite(lineWidth) || lineWidth <= 0) {
    return;
  }
  ctx.beginPath();
  ctx.moveTo(x - halfWidth, y);
  ctx.lineTo(x + halfWidth, y);
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.stroke();
}

function drawSinglePoint(
  ctx: CanvasRenderingContext2D,
  point: HlcScreenPoint,
  effectiveBarSpacing: number,
  options: HlcAreaSeriesOptions,
): void {
  const halfWidth = Math.max(1, Math.min(4, (Number.isFinite(effectiveBarSpacing) ? effectiveBarSpacing : 6) * 0.35));
  const width = halfWidth * 2;

  const topBandTop = Math.min(point.highY, point.closeY);
  const topBandHeight = Math.abs(point.closeY - point.highY);
  if (topBandHeight > 0) {
    ctx.fillStyle = resolveSeriesColor(options.areaTopFillColor, HLC_AREA_DEFAULTS.areaTopFillColor);
    ctx.fillRect(point.x - halfWidth, topBandTop, width, topBandHeight);
  }

  const bottomBandTop = Math.min(point.closeY, point.lowY);
  const bottomBandHeight = Math.abs(point.lowY - point.closeY);
  if (bottomBandHeight > 0) {
    ctx.fillStyle = resolveSeriesColor(options.areaBottomFillColor, HLC_AREA_DEFAULTS.areaBottomFillColor);
    ctx.fillRect(point.x - halfWidth, bottomBandTop, width, bottomBandHeight);
  }

  strokeHorizontalTick(
    ctx,
    point.x,
    halfWidth,
    point.highY,
    resolveSeriesColor(options.highLineColor, HLC_AREA_DEFAULTS.highLineColor),
    options.highLineWidth,
  );
  strokeHorizontalTick(
    ctx,
    point.x,
    halfWidth,
    point.lowY,
    resolveSeriesColor(options.lowLineColor, HLC_AREA_DEFAULTS.lowLineColor),
    options.lowLineWidth,
  );
  strokeHorizontalTick(
    ctx,
    point.x,
    halfWidth,
    point.closeY,
    resolveSeriesColor(options.closeLineColor, HLC_AREA_DEFAULTS.closeLineColor),
    options.closeLineWidth,
  );
}

class HlcAreaPaneRenderer implements ICustomSeriesPaneRenderer {
  private _data: PaneRendererCustomData<UTCTimestamp, HlcAreaData> | null = null;
  private _options: HlcAreaSeriesOptions = HLC_AREA_DEFAULTS;

  update(
    data: PaneRendererCustomData<UTCTimestamp, HlcAreaData>,
    options: HlcAreaSeriesOptions,
  ): void {
    this._data = data;
    this._options = options;
  }

  draw(target: CustomCanvasTarget2D, priceConverter: PriceToCoordinateConverter): void {
    const data = this._data;
    if (!data || data.bars.length === 0 || data.visibleRange === null) {
      return;
    }

    const runs = collectPointRuns(data, priceConverter);
    if (runs.length === 0) {
      return;
    }

    const options = this._options;
    const effectiveBarSpacing = data.barSpacing * data.conflationFactor;
    const highColor = resolveSeriesColor(options.highLineColor, HLC_AREA_DEFAULTS.highLineColor);
    const lowColor = resolveSeriesColor(options.lowLineColor, HLC_AREA_DEFAULTS.lowLineColor);
    const closeColor = resolveSeriesColor(options.closeLineColor, HLC_AREA_DEFAULTS.closeLineColor);
    const topFill = resolveSeriesColor(options.areaTopFillColor, HLC_AREA_DEFAULTS.areaTopFillColor);
    const bottomFill = resolveSeriesColor(options.areaBottomFillColor, HLC_AREA_DEFAULTS.areaBottomFillColor);

    target.useMediaCoordinateSpace(({ context: ctx }) => {
      ctx.save();
      try {
        for (const run of runs) {
          if (run.length === 1) {
            drawSinglePoint(ctx, run[0], effectiveBarSpacing, options);
            continue;
          }

          fillBandPolygon(ctx, run, "highY", "closeY", topFill);
          fillBandPolygon(ctx, run, "closeY", "lowY", bottomFill);
          strokePolyline(ctx, run, "highY", highColor, options.highLineWidth);
          strokePolyline(ctx, run, "lowY", lowColor, options.lowLineWidth);
          strokePolyline(ctx, run, "closeY", closeColor, options.closeLineWidth);
        }
      } finally {
        ctx.restore();
      }
    });
  }
}

/** TradingView HLC Area custom series view for lightweight-charts v5. */
export class HlcAreaSeries
  implements ICustomSeriesPaneView<UTCTimestamp, HlcAreaData, HlcAreaSeriesOptions>
{
  private readonly _renderer = new HlcAreaPaneRenderer();

  renderer(): ICustomSeriesPaneRenderer {
    return this._renderer;
  }

  update(
    data: PaneRendererCustomData<UTCTimestamp, HlcAreaData>,
    seriesOptions: HlcAreaSeriesOptions,
  ): void {
    this._renderer.update(data, seriesOptions);
  }

  priceValueBuilder(plotRow: HlcAreaData): CustomSeriesPricePlotValues {
    return hlcPriceValueBuilder(plotRow);
  }

  isWhitespace(
    data: HlcAreaData | CustomSeriesWhitespaceData<UTCTimestamp>,
  ): data is CustomSeriesWhitespaceData<UTCTimestamp> {
    return isHlcBarWhitespace(data);
  }

  defaultOptions(): HlcAreaSeriesOptions {
    return {
      ...HLC_AREA_DEFAULTS,
      priceFormat: { ...HLC_AREA_DEFAULTS.priceFormat },
    };
  }
}
