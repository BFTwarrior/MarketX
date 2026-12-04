import type { IPrimitivePaneRenderer, IPrimitivePaneView, ISeriesPrimitive, SeriesAttachedParameter } from "lightweight-charts";

export interface NativePriceMarkerSource {
  price: number;
  priceText: string;
  color: string;
  countdown: string | null;
  symbolText: string | null;
  symbolBackground: string;
  symbolColor: string;
}

export class NativePriceMarker implements ISeriesPrimitive {
  private active = false;
  private requestUpdate: (() => void) | null = null;
  private readonly views: readonly IPrimitivePaneView[];

  constructor(
    private readonly read: () => NativePriceMarkerSource | null,
    private readonly project: (price: number) => number | null,
    private readonly onPaint: (source: NativePriceMarkerSource | null, coordinate: number | null) => void,
  ) {
    const renderer: IPrimitivePaneRenderer = { draw: (target) => {
      if (!this.active) return;
      target.useMediaCoordinateSpace(({ context, mediaSize }) => {
        const source = this.read();
        const y = source && Number.isFinite(source.price) ? this.project(source.price) : null;
        // Keep the price anchor in price space. Clipping belongs to the axis
        // canvas; pinning the tag to a viewport edge breaks fixed-price gaps.
        if (!source || y === null || !Number.isFinite(y) || y < 0 || y > mediaSize.height) {
          this.onPaint(source, null);
          return;
        }
        const nameHeight = source.symbolText ? 14 : 0;
        const top = y - 8 - nameHeight;
        const height = nameHeight + 16 + (source.countdown ? 16 : 0);
        context.save();
        context.beginPath();
        context.roundRect(0, top, mediaSize.width, height, 3);
        context.fillStyle = source.color;
        context.fill();
        context.textAlign = "left";
        context.textBaseline = "middle";
        if (source.symbolText) {
          context.fillStyle = source.symbolBackground;
          context.fillRect(0, top, mediaSize.width, nameHeight);
          context.fillStyle = source.symbolColor;
          context.font = '500 9px Arial, "Microsoft YaHei", sans-serif';
          context.fillText(source.symbolText, 4, top + nameHeight / 2);
        }
        context.fillStyle = "#ffffff";
        context.font = '500 12px Arial, "Microsoft YaHei", sans-serif';
        context.fillText(source.priceText, 8, y);
        if (source.countdown) context.fillText(source.countdown, 8, y + 16);
        context.restore();
        this.onPaint(source, y);
      });
    } };
    this.views = [{ zOrder: () => "top", renderer: () => renderer }];
  }
  attached({ requestUpdate }: SeriesAttachedParameter): void {
    this.active = true;
    this.requestUpdate = requestUpdate;
  }
  detached(): void {
    this.active = false;
    this.requestUpdate = null;
  }
  refresh(): void { this.requestUpdate?.(); }
  priceAxisPaneViews(): readonly IPrimitivePaneView[] { return this.views; }
}

export type NativePriceMarkerRenderer = IPrimitivePaneRenderer;
