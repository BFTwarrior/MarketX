import type {
  CustomData,
  CustomSeriesOptions,
  CustomSeriesPricePlotValues,
  CustomSeriesWhitespaceData,
  ICustomSeriesPaneRenderer,
  ICustomSeriesPaneView,
  PaneRendererCustomData,
  PriceToCoordinateConverter,
  UTCTimestamp,
} from "lightweight-charts";
import {
  BASE_CUSTOM_SERIES_OPTIONS,
  resolveSeriesColor,
  resolveVisibleBounds,
} from "./shared";

type CanvasTarget = Parameters<ICustomSeriesPaneRenderer["draw"]>[0];

export interface RenkoSeriesData extends CustomData<UTCTimestamp> {
  open: number;
  high: number;
  low: number;
  close: number;
  direction: 1 | -1;
  wickHigh?: number;
  wickLow?: number;
}

export interface KagiSeriesData extends CustomData<UTCTimestamp> {
  price: number;
  direction: 1 | -1;
  yang: boolean;
}

export interface PointAndFigureSeriesData extends CustomData<UTCTimestamp> {
  lowBox: number;
  highBox: number;
  boxSize: number;
  mark: "X" | "O";
  direction: 1 | -1;
}

export interface NonTimePriceSeriesOptions extends CustomSeriesOptions {
  upColor: string;
  downColor: string;
}

const DEFAULTS: NonTimePriceSeriesOptions = {
  ...BASE_CUSTOM_SERIES_OPTIONS,
  upColor: "#089981",
  downColor: "#f23645",
};

function validPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function candleLikeWhitespace(
  data: RenkoSeriesData | CustomSeriesWhitespaceData<UTCTimestamp>,
): data is CustomSeriesWhitespaceData<UTCTimestamp> {
  const row = data as Partial<RenkoSeriesData>;
  return !validPrice(row.open) || !validPrice(row.high) || !validPrice(row.low) || !validPrice(row.close);
}

function renkoPriceValues(row: RenkoSeriesData): CustomSeriesPricePlotValues {
  return [row.high, row.low, row.close];
}

class RenkoRenderer implements ICustomSeriesPaneRenderer {
  private data: PaneRendererCustomData<UTCTimestamp, RenkoSeriesData> | null = null;
  private options: NonTimePriceSeriesOptions = DEFAULTS;

  update(data: PaneRendererCustomData<UTCTimestamp, RenkoSeriesData>, options: NonTimePriceSeriesOptions): void {
    this.data = data;
    this.options = options;
  }

  draw(target: CanvasTarget, toY: PriceToCoordinateConverter): void {
    const data = this.data;
    if (!data || data.visibleRange === null || data.bars.length === 0) return;
    const bounds = resolveVisibleBounds(data.bars.length, data.visibleRange, 1);
    if (!bounds) return;
    const spacing = data.barSpacing * data.conflationFactor;
    const width = Math.max(1, Math.round(spacing));
    const up = resolveSeriesColor(this.options.upColor, DEFAULTS.upColor);
    const down = resolveSeriesColor(this.options.downColor, DEFAULTS.downColor);

    target.useBitmapCoordinateSpace(({ context: ctx, horizontalPixelRatio: hr, verticalPixelRatio: vr }) => {
      ctx.save();
      try {
        for (let index = bounds.from; index < bounds.to; index += 1) {
          const bar = data.bars[index];
          const row = bar.originalData;
          const openY = toY(row.open);
          const closeY = toY(row.close);
          if (!Number.isFinite(bar.x) || openY === null || closeY === null) continue;
          const color = row.direction > 0 ? up : down;
          const x = Math.round(bar.x * hr);
          const yOpen = Math.round(openY * vr);
          const yClose = Math.round(closeY * vr);
          const bodyTop = Math.min(yOpen, yClose);
          const bodyHeight = Math.max(1, Math.abs(yClose - yOpen));
          const bodyWidth = Math.max(1, Math.round(width * hr));

          const wickHigh = validPrice(row.wickHigh) ? row.wickHigh : row.high;
          const wickLow = validPrice(row.wickLow) ? row.wickLow : row.low;
          const bodyTopY = Math.min(yOpen, yClose);
          const bodyBottomY = Math.max(yOpen, yClose);
          const wickY = row.direction > 0 ? toY(wickLow) : toY(wickHigh);
          const hasWick = row.direction > 0
            ? wickLow < Math.min(row.open, row.close)
            : wickHigh > Math.max(row.open, row.close);
          if (hasWick && wickY !== null) {
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(1, Math.round(hr));
            ctx.beginPath();
            ctx.moveTo(x, Math.round((row.direction > 0 ? bodyBottomY : bodyTopY) * vr));
            ctx.lineTo(x, Math.round(wickY * vr));
            ctx.stroke();
          }

          ctx.fillStyle = color;
          ctx.fillRect(x - Math.floor(bodyWidth / 2), bodyTop, bodyWidth, bodyHeight);
        }
      } finally {
        ctx.restore();
      }
    });
  }
}

export class RenkoSeries implements ICustomSeriesPaneView<UTCTimestamp, RenkoSeriesData, NonTimePriceSeriesOptions> {
  private readonly paneRenderer = new RenkoRenderer();
  renderer(): ICustomSeriesPaneRenderer { return this.paneRenderer; }
  update(data: PaneRendererCustomData<UTCTimestamp, RenkoSeriesData>, options: NonTimePriceSeriesOptions): void {
    this.paneRenderer.update(data, options);
  }
  priceValueBuilder(row: RenkoSeriesData): CustomSeriesPricePlotValues { return renkoPriceValues(row); }
  isWhitespace(data: RenkoSeriesData | CustomSeriesWhitespaceData<UTCTimestamp>): data is CustomSeriesWhitespaceData<UTCTimestamp> {
    return candleLikeWhitespace(data);
  }
  defaultOptions(): NonTimePriceSeriesOptions { return { ...DEFAULTS, priceFormat: { ...DEFAULTS.priceFormat } }; }
}

class KagiRenderer implements ICustomSeriesPaneRenderer {
  private data: PaneRendererCustomData<UTCTimestamp, KagiSeriesData> | null = null;
  private options: NonTimePriceSeriesOptions = DEFAULTS;

  update(data: PaneRendererCustomData<UTCTimestamp, KagiSeriesData>, options: NonTimePriceSeriesOptions): void {
    this.data = data;
    this.options = options;
  }

  draw(target: CanvasTarget, toY: PriceToCoordinateConverter): void {
    const data = this.data;
    if (!data || data.visibleRange === null || data.bars.length < 2) return;
    const bounds = resolveVisibleBounds(data.bars.length, data.visibleRange, 1);
    if (!bounds) return;
    const up = resolveSeriesColor(this.options.upColor, DEFAULTS.upColor);
    const down = resolveSeriesColor(this.options.downColor, DEFAULTS.downColor);

    target.useBitmapCoordinateSpace(({ context: ctx, horizontalPixelRatio: hr, verticalPixelRatio: vr }) => {
      ctx.save();
      try {
        for (let index = Math.max(1, bounds.from); index < bounds.to; index += 1) {
          const previous = data.bars[index - 1];
          const current = data.bars[index];
          const fromY = toY(previous.originalData.price);
          const to = toY(current.originalData.price);
          if (!Number.isFinite(previous.x) || !Number.isFinite(current.x) || fromY === null || to === null) continue;
          const direction = previous.originalData.direction;
          ctx.strokeStyle = direction > 0 ? up : down;
          ctx.lineWidth = Math.max(1, Math.round((current.originalData.yang ? 2 : 1) * hr));
          ctx.beginPath();
          ctx.moveTo(Math.round(previous.x * hr), Math.round(fromY * vr));
          ctx.lineTo(Math.round(previous.x * hr), Math.round(to * vr));
          ctx.lineTo(Math.round(current.x * hr), Math.round(to * vr));
          ctx.stroke();
        }
      } finally {
        ctx.restore();
      }
    });
  }
}

export class KagiSeries implements ICustomSeriesPaneView<UTCTimestamp, KagiSeriesData, NonTimePriceSeriesOptions> {
  private readonly paneRenderer = new KagiRenderer();
  renderer(): ICustomSeriesPaneRenderer { return this.paneRenderer; }
  update(data: PaneRendererCustomData<UTCTimestamp, KagiSeriesData>, options: NonTimePriceSeriesOptions): void {
    this.paneRenderer.update(data, options);
  }
  priceValueBuilder(row: KagiSeriesData): CustomSeriesPricePlotValues { return [row.price]; }
  isWhitespace(data: KagiSeriesData | CustomSeriesWhitespaceData<UTCTimestamp>): data is CustomSeriesWhitespaceData<UTCTimestamp> {
    return !validPrice((data as Partial<KagiSeriesData>).price);
  }
  defaultOptions(): NonTimePriceSeriesOptions { return { ...DEFAULTS, priceFormat: { ...DEFAULTS.priceFormat } }; }
}

class PointAndFigureRenderer implements ICustomSeriesPaneRenderer {
  private data: PaneRendererCustomData<UTCTimestamp, PointAndFigureSeriesData> | null = null;
  private options: NonTimePriceSeriesOptions = DEFAULTS;

  update(data: PaneRendererCustomData<UTCTimestamp, PointAndFigureSeriesData>, options: NonTimePriceSeriesOptions): void {
    this.data = data;
    this.options = options;
  }

  draw(target: CanvasTarget, toY: PriceToCoordinateConverter): void {
    const data = this.data;
    if (!data || data.visibleRange === null || data.bars.length === 0) return;
    const bounds = resolveVisibleBounds(data.bars.length, data.visibleRange, 1);
    if (!bounds) return;
    const width = Math.max(1, Math.round(data.barSpacing * data.conflationFactor * 0.72));
    const up = resolveSeriesColor(this.options.upColor, DEFAULTS.upColor);
    const down = resolveSeriesColor(this.options.downColor, DEFAULTS.downColor);

    target.useBitmapCoordinateSpace(({ context: ctx, horizontalPixelRatio: hr, verticalPixelRatio: vr }) => {
      ctx.save();
      try {
        for (let index = bounds.from; index < bounds.to; index += 1) {
          const bar = data.bars[index];
          const column = bar.originalData;
          const step = column.boxSize;
          if (!Number.isFinite(bar.x) || !validPrice(step) || step <= 0) continue;
          const color = column.direction > 0 ? up : down;
          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(1, Math.round(hr));
          const x = Math.round(bar.x * hr);
          const start = Math.ceil((column.lowBox - step * 1e-8) / step);
          const end = Math.floor((column.highBox + step * 1e-8) / step);
          for (let row = start; row <= end; row += 1) {
            const y = toY(row * step);
            const nextY = toY((row + 1) * step);
            if (y === null || nextY === null) continue;
            const centerY = Math.round(((y + nextY) / 2) * vr);
            // TradingView's P&F glyphs follow the BOX height, not the candle slot
            // width: the x axis is a column index, so a column may sit many bar
            // slots apart and the mark must still fill its cell. The slot width is
            // only an upper bound so neighbouring columns never touch.
            const slotPx = Math.max(1, Math.round(width * hr));
            const cellPx = Math.max(2, Math.round(Math.abs(nextY - y) * vr));
            const size = Math.max(
              6,
              Math.round(Math.min(cellPx * 0.9, Math.max(slotPx, cellPx * 0.7))),
            );
            const half = Math.max(2, Math.floor(size / 2));
            ctx.beginPath();
            if (column.mark === "X") {
              ctx.moveTo(x - half, centerY - half);
              ctx.lineTo(x + half, centerY + half);
              ctx.moveTo(x - half, centerY + half);
              ctx.lineTo(x + half, centerY - half);
            } else {
              ctx.ellipse(x, centerY, half, half, 0, 0, Math.PI * 2);
            }
            ctx.stroke();
          }
        }
      } finally {
        ctx.restore();
      }
    });
  }
}

export class PointAndFigureSeries implements ICustomSeriesPaneView<UTCTimestamp, PointAndFigureSeriesData, NonTimePriceSeriesOptions> {
  private readonly paneRenderer = new PointAndFigureRenderer();
  renderer(): ICustomSeriesPaneRenderer { return this.paneRenderer; }
  update(data: PaneRendererCustomData<UTCTimestamp, PointAndFigureSeriesData>, options: NonTimePriceSeriesOptions): void {
    this.paneRenderer.update(data, options);
  }
  priceValueBuilder(row: PointAndFigureSeriesData): CustomSeriesPricePlotValues {
    return [row.highBox, row.lowBox, (row.highBox + row.lowBox) / 2];
  }
  isWhitespace(data: PointAndFigureSeriesData | CustomSeriesWhitespaceData<UTCTimestamp>): data is CustomSeriesWhitespaceData<UTCTimestamp> {
    const row = data as Partial<PointAndFigureSeriesData>;
    return !validPrice(row.lowBox) || !validPrice(row.highBox) || !validPrice(row.boxSize) || row.boxSize <= 0;
  }
  defaultOptions(): NonTimePriceSeriesOptions { return { ...DEFAULTS, priceFormat: { ...DEFAULTS.priceFormat } }; }
}
