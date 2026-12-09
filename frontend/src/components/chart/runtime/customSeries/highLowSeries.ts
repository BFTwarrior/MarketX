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

export type HighLowData = HlcBarData;

export type HighLowSeriesOptions = CustomSeriesOptions;

/**
 * TradingView High-Low bar defaults verified against live reference rendering:
 * uniform solid #2962ff bars spanning high-to-low with 5px body at 6px spacing.
 */
export const HIGH_LOW_DEFAULTS: HighLowSeriesOptions = {
  ...BASE_CUSTOM_SERIES_OPTIONS,
  color: "#2962ff",
};

/** Computes solid vertical bar width (~80% of barSpacing, minimum 1px). */
export function resolveHighLowBarWidth(effectiveBarSpacing: number): number {
  if (!Number.isFinite(effectiveBarSpacing) || effectiveBarSpacing <= 0) {
    return 1;
  }
  return Math.max(1, Math.round(effectiveBarSpacing * 0.8));
}

/** Converts an OHLC candle to lightweight-charts custom series High-Low data. */
export function toHighLowData(candle: Candle): HighLowData {
  return {
    time: candle.time as UTCTimestamp,
    high: candle.high,
    low: candle.low,
    close: candle.close,
  };
}

class HighLowPaneRenderer implements ICustomSeriesPaneRenderer {
  private _data: PaneRendererCustomData<UTCTimestamp, HighLowData> | null = null;
  private _options: HighLowSeriesOptions = HIGH_LOW_DEFAULTS;

  update(
    data: PaneRendererCustomData<UTCTimestamp, HighLowData>,
    options: HighLowSeriesOptions,
  ): void {
    this._data = data;
    this._options = options;
  }

  draw(target: CustomCanvasTarget2D, priceConverter: PriceToCoordinateConverter): void {
    const data = this._data;
    if (!data || data.bars.length === 0 || data.visibleRange === null) {
      return;
    }

    const bounds = resolveVisibleBounds(data.bars.length, data.visibleRange, 1);
    if (!bounds) {
      return;
    }

    const seriesDefaultColor = resolveSeriesColor(this._options.color, HIGH_LOW_DEFAULTS.color);
    const barWidthMedia = resolveHighLowBarWidth(data.barSpacing * data.conflationFactor);

    target.useBitmapCoordinateSpace(({ context: ctx, horizontalPixelRatio, verticalPixelRatio }) => {
      ctx.save();
      try {
        const barWidthBitmap = Math.max(1, Math.round(barWidthMedia * horizontalPixelRatio));
        const halfLeftBitmap = Math.floor(barWidthBitmap / 2);
        let currentColor = "";

        for (let i = bounds.from; i < bounds.to; i += 1) {
          const bar = data.bars[i];
          const highY = priceConverter(bar.originalData.high);
          const lowY = priceConverter(bar.originalData.low);

          if (
            !Number.isFinite(bar.x) ||
            highY === null ||
            lowY === null ||
            !Number.isFinite(highY) ||
            !Number.isFinite(lowY)
          ) {
            continue;
          }

          const fillColor = resolveSeriesColor(bar.barColor, seriesDefaultColor);
          if (fillColor !== currentColor) {
            ctx.fillStyle = fillColor;
            currentColor = fillColor;
          }

          const xLeft = Math.round(bar.x * horizontalPixelRatio) - halfLeftBitmap;
          const yTop = Math.round(Math.min(highY, lowY) * verticalPixelRatio);
          const yBottom = Math.round(Math.max(highY, lowY) * verticalPixelRatio);
          const height = Math.max(1, yBottom - yTop);

          ctx.fillRect(xLeft, yTop, barWidthBitmap, height);
        }
      } finally {
        ctx.restore();
      }
    });
  }
}

/** TradingView High-Low custom series view for lightweight-charts v5. */
export class HighLowSeries
  implements ICustomSeriesPaneView<UTCTimestamp, HighLowData, HighLowSeriesOptions>
{
  private readonly _renderer = new HighLowPaneRenderer();

  renderer(): ICustomSeriesPaneRenderer {
    return this._renderer;
  }

  update(
    data: PaneRendererCustomData<UTCTimestamp, HighLowData>,
    seriesOptions: HighLowSeriesOptions,
  ): void {
    this._renderer.update(data, seriesOptions);
  }

  priceValueBuilder(plotRow: HighLowData): CustomSeriesPricePlotValues {
    return hlcPriceValueBuilder(plotRow);
  }

  isWhitespace(
    data: HighLowData | CustomSeriesWhitespaceData<UTCTimestamp>,
  ): data is CustomSeriesWhitespaceData<UTCTimestamp> {
    return isHlcBarWhitespace(data);
  }

  defaultOptions(): HighLowSeriesOptions {
    return {
      ...HIGH_LOW_DEFAULTS,
      priceFormat: { ...HIGH_LOW_DEFAULTS.priceFormat },
    };
  }
}
