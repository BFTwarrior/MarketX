import type {
  CustomData,
  CustomSeriesOptions,
  CustomSeriesPricePlotValues,
  CustomSeriesWhitespaceData,
  ICustomSeriesPaneRenderer,
  ICustomSeriesPaneView,
  PaneRendererCustomData,
  PriceToCoordinateConverter,
  Time,
} from "lightweight-charts";
import {
  BASE_CUSTOM_SERIES_OPTIONS,
  resolveSeriesColor,
  resolveVisibleBounds,
} from "./shared";

type CustomCanvasTarget2D = Parameters<ICustomSeriesPaneRenderer["draw"]>[0];

export interface BandFillData extends CustomData<Time> {
  value: number;
  lowerValue: number;
}

export type BandFillSeriesOptions = CustomSeriesOptions;

export const BAND_FILL_DEFAULTS: BandFillSeriesOptions = {
  ...BASE_CUSTOM_SERIES_OPTIONS,
  color: "rgba(33, 150, 243, 0.08)",
  lastValueVisible: false,
  priceLineVisible: false,
  baseLineVisible: false,
};

interface BandScreenPoint {
  x: number;
  upperY: number;
  lowerY: number;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isBandWhitespace(
  data: BandFillData | CustomSeriesWhitespaceData<Time>,
): data is CustomSeriesWhitespaceData<Time> {
  const candidate = data as Partial<BandFillData>;
  return !isFiniteNumber(candidate.value) || !isFiniteNumber(candidate.lowerValue);
}

function collectBandRuns(
  data: PaneRendererCustomData<Time, BandFillData>,
  priceConverter: PriceToCoordinateConverter,
): BandScreenPoint[][] {
  const bounds = resolveVisibleBounds(data.bars.length, data.visibleRange, 1);
  if (!bounds) return [];

  const runs: BandScreenPoint[][] = [];
  let current: BandScreenPoint[] = [];

  for (let i = bounds.from; i < bounds.to; i += 1) {
    const bar = data.bars[i];
    const upperY = priceConverter(bar.originalData.value);
    const lowerY = priceConverter(bar.originalData.lowerValue);
    if (
      !Number.isFinite(bar.x) ||
      upperY === null ||
      lowerY === null ||
      !Number.isFinite(upperY) ||
      !Number.isFinite(lowerY)
    ) {
      if (current.length > 0) {
        runs.push(current);
        current = [];
      }
      continue;
    }
    current.push({ x: bar.x, upperY, lowerY });
  }
  if (current.length > 0) runs.push(current);
  return runs;
}

class BandFillPaneRenderer implements ICustomSeriesPaneRenderer {
  private _data: PaneRendererCustomData<Time, BandFillData> | null = null;
  private _options: BandFillSeriesOptions = BAND_FILL_DEFAULTS;

  update(
    data: PaneRendererCustomData<Time, BandFillData>,
    options: BandFillSeriesOptions,
  ): void {
    this._data = data;
    this._options = options;
  }

  draw(target: CustomCanvasTarget2D, priceConverter: PriceToCoordinateConverter): void {
    const data = this._data;
    if (!data || data.bars.length === 0 || data.visibleRange === null) return;

    const runs = collectBandRuns(data, priceConverter);
    if (runs.length === 0) return;

    const fillStyle = resolveSeriesColor(
      this._options.color,
      BAND_FILL_DEFAULTS.color,
    );
    const barWidth = Math.max(2, Math.min(8, (data.barSpacing * data.conflationFactor) * 0.7));

    target.useMediaCoordinateSpace(({ context: ctx }) => {
      ctx.save();
      ctx.fillStyle = fillStyle;
      try {
        for (const run of runs) {
          if (run.length === 1) {
            const top = Math.min(run[0].upperY, run[0].lowerY);
            const height = Math.abs(run[0].lowerY - run[0].upperY);
            if (height > 0) ctx.fillRect(run[0].x - barWidth / 2, top, barWidth, height);
            continue;
          }
          ctx.beginPath();
          ctx.moveTo(run[0].x, run[0].upperY);
          for (let i = 1; i < run.length; i += 1) {
            ctx.lineTo(run[i].x, run[i].upperY);
          }
          for (let i = run.length - 1; i >= 0; i -= 1) {
            ctx.lineTo(run[i].x, run[i].lowerY);
          }
          ctx.closePath();
          ctx.fill();
        }
      } finally {
        ctx.restore();
      }
    });
  }
}

/** Custom lightweight-charts v5 series rendering translucent fills between two curves. */
export class BandFillSeries
  implements ICustomSeriesPaneView<Time, BandFillData, BandFillSeriesOptions>
{
  private readonly _renderer = new BandFillPaneRenderer();

  renderer(): ICustomSeriesPaneRenderer {
    return this._renderer;
  }

  update(
    data: PaneRendererCustomData<Time, BandFillData>,
    seriesOptions: BandFillSeriesOptions,
  ): void {
    this._renderer.update(data, seriesOptions);
  }

  priceValueBuilder(plotRow: BandFillData): CustomSeriesPricePlotValues {
    return [plotRow.value, plotRow.lowerValue, plotRow.value];
  }

  isWhitespace(
    data: BandFillData | CustomSeriesWhitespaceData<Time>,
  ): data is CustomSeriesWhitespaceData<Time> {
    return isBandWhitespace(data);
  }

  defaultOptions(): BandFillSeriesOptions {
    return {
      ...BAND_FILL_DEFAULTS,
      priceFormat: { ...BAND_FILL_DEFAULTS.priceFormat },
    };
  }
}
