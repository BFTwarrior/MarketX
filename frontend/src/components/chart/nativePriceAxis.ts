import type {
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";

/**
 * TradingView parity for the price axis.
 *
 * Measured on current cn.tradingview.com (light theme, 2026-11-16):
 * - static price labels target a pixel gap of ~35px at every zoom
 *   level; only the snapped step value changes (1/2/2.5/4/5 × 10^n)
 * - custom horizontal grid lines share the label y positions and paint 1px of
 *   ink every 4px (#d5d5d5 on white)
 *
 * In the light theme, Lightweight Charts paints its own labels with a different
 * minimum gap (60px at fontSize 13) and offers no spacing option, so the static
 * labels and horizontal grid are drawn here instead. The native light labels
 * are hidden; dark-theme labels and grid remain native. The crosshair label and
 * current-price tag keep painting through Lightweight Charts in both themes.
 */

const STEP_MANTISSAS = [1, 2, 2.5, 4, 5] as const;
/** Minimum pixel gap between price-axis labels, matching TradingView's floor. */
const MIN_LABEL_GAP = 34;
const LABEL_OUTER_PADDING = 8;

/**
 * Relative width of the price-step hysteresis band, expressed as a fraction of
 * `TARGET_LABEL_GAP`. Without it, `resolvePriceStep` re-picks a step on every
 * presentation update, so a slow price-scale drag makes the labels chatter
 * between two adjacent steps right at the nearest-step midpoint (measured swing
 * 23.4px, e.g. 200 <-> 100 and 100 <-> 50).
 *
 * At a 2x step transition the two candidate gaps are `g` and `2g` with
 * `|g - 35| == |2g - 35|`, which solves to `g = 23.33px`. Holding a step through
 * that midpoint therefore needs a band at least `1 - 23.33/35 = 0.333` wide.
 * 0.35 clears it with margin, so the pass through the boundary keeps whichever
 * step was already active and the switch is deferred instead of flapping.
 */
/** Extra pixel headroom a finer step must clear before replacing a coarser one. */
const STEP_UP_DEADBAND_PX = 6;

/** Minimum tile period, guards the pattern against a zero-width tile. */
const GRID_PATTERN_MIN_PERIOD = 1;

export interface NativePriceAxisTheme {
  labelColor: string;
  side?: "left" | "right";
  fontSize: number;
  fontFamily: string;
  gridColor: string;
  showLabels: boolean;
  /** Ink/gap in px for the dotted grid, e.g. [1, 3] for TradingView. */
  gridDash: readonly [number, number];
  showGrid: boolean;
}

export interface NativePriceAxisTick {
  price: number;
  text: string;
  major: boolean;
}

export type NativePriceGridStyle = "solid" | "dashed" | "dotted";

export function shouldShowNativePriceAxisLabels(_theme: "light" | "dark", labelsVisible: boolean): boolean {
  return labelsVisible;
}

export function resolveNativePriceGrid(
  grid: { visible?: boolean; color?: string } | undefined,
  style: NativePriceGridStyle,
): Pick<NativePriceAxisTheme, "gridColor" | "gridDash" | "showGrid"> {
  const gridDash: Record<NativePriceGridStyle, readonly [number, number]> = {
    solid: [1, 0],
    dashed: [2, 2],
    // The TradingView reference grid uses a 1px dot with a 3px gap.
    dotted: [1, 3],
  };
  return {
    gridColor: grid?.color ?? "#d5d5d5",
    gridDash: gridDash[style],
    showGrid: grid?.visible ?? false,
  };
}

/**
 * Finest step whose pixel gap meets `minGap` (34px, matching TradingView's
 * measured 33.7-35.1px minimum density floor across heights and zoom levels).
 */
export function resolvePriceStep(pxPerUnit: number, minGap = MIN_LABEL_GAP): number {
  if (!Number.isFinite(pxPerUnit) || pxPerUnit <= 0) return 1;
  for (let exponent = -8; exponent <= 9; exponent += 1) {
    for (const mantissa of STEP_MANTISSAS) {
      const step = mantissa * 10 ** exponent;
      if (step * pxPerUnit + 1e-9 >= minGap) return step;
    }
  }
  return 5 * 10 ** 9;
}

/**
 * Step selection with an asymmetric hysteresis deadband above `minGap`.
 * Immediately steps up when zooming in compresses `previousStep` below `minGap`
 * so labels never crowd, while holding `previousStep` until a finer step
 * clears `minGap + STEP_UP_DEADBAND_PX` to eliminate boundary flicker on drag.
 */
export function resolveHystereticPriceStep(
  pxPerUnit: number,
  previousStep: number | null,
  minGap = MIN_LABEL_GAP,
): number {
  if (!Number.isFinite(pxPerUnit) || pxPerUnit <= 0) return 1;
  if (previousStep === null || !Number.isFinite(previousStep) || previousStep <= 0) {
    return resolvePriceStep(pxPerUnit, minGap);
  }
  const previousGap = previousStep * pxPerUnit;
  if (previousGap + 1e-9 < minGap) {
    return resolvePriceStep(pxPerUnit, minGap);
  }
  const finerStep = resolvePriceStep(pxPerUnit, minGap + STEP_UP_DEADBAND_PX);
  return finerStep < previousStep ? finerStep : previousStep;
}

/** Hide labels within half a line height of the plot edges so digits do not clip. */
export function isPriceLabelVisible(y: number, height: number, fontSize: number): boolean {
  if (!Number.isFinite(y) || !Number.isFinite(height) || !Number.isFinite(fontSize)) {
    return false;
  }
  const halfFont = Math.ceil(fontSize / 2);
  return y >= halfFont && y <= height - halfFont;
}

export function formatPriceTick(price: number, precision: number): string {
  const fixed = price.toFixed(Math.max(0, Math.min(8, precision)));
  const [whole, fraction] = fixed.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction ? `${grouped}.${fraction}` : grouped;
}

/** Ticks for [min,max] snapped to a step that keeps approximately 35px between labels. */
export function buildPriceTicks(
  min: number,
  max: number,
  pxPerUnit: number,
  precision: number,
  previousStep: number | null = null,
): { ticks: NativePriceAxisTick[]; step: number } {
  const digits = Math.max(0, Math.min(8, precision));
  const unit = 10 ** digits;
  const minimum = resolveHystereticPriceStep(pxPerUnit, previousStep);
  // Work in whole price increments so rounding cannot duplicate a label.
  const stride = Math.max(1, Math.ceil(minimum * unit - 1e-8));
  const step = stride / unit;
  const ticks: NativePriceAxisTick[] = [];
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return { ticks, step };

  // At a 0.20 step emphasize whole prices. Scale that hierarchy with zoom.
  const decade = 10 ** Math.floor(Math.log10(stride));
  const majorInterval = stride === decade ? 10 : 5;
  const first = Math.ceil(min / step - 1e-8);
  const last = Math.floor(max / step + 1e-8);
  for (let offset = 0; offset < 500 && first + offset <= last; offset++) {
    const index = first + offset;
    const price = index * stride / unit;
    ticks.push({ price, text: formatPriceTick(price, digits), major: index % majorInterval === 0 });
  }
  return { ticks, step };
}

/**
 * Cache of grid tiles, keyed per rendering context and by the exact paint
 * parameters. The pattern only changes when the grid colour or dash geometry
 * changes, so one tile per combination is enough for the lifetime of the canvas.
 * Keyed by context because a pattern carries the state of the context that
 * created it and must not be shared with another one.
 */
const gridPatternCache = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasPattern>>();

/**
 * One horizontal grid line as a repeating tile: `ink` painted px then
 * `period - ink` empty px, repeating horizontally.
 *
 * The previous renderer called `fillRect` once per dash across the full pane
 * width: ~11,284 fill operations and 2.657ms per frame on the reference chart.
 * Building the dash run once and filling through `createPattern` needs one fill
 * per grid line (26 calls, 0.010ms) and paints the same ink.
 *
 * The tile is built in media (CSS) px and the caller fills in media space, so it
 * inherits exactly the same device-pixel scaling the per-dash `fillRect` had —
 * a solid-colour tile stays pixel-exact at any devicePixelRatio.
 */
function buildGridPattern(
  context: CanvasRenderingContext2D,
  color: string,
  inkPx: number,
  periodPx: number,
): CanvasPattern | null {
  const cacheKey = `${color}|${inkPx}|${periodPx}`;
  let contextCache = gridPatternCache.get(context);
  if (!contextCache) {
    contextCache = new Map<string, CanvasPattern>();
    gridPatternCache.set(context, contextCache);
  }
  const cached = contextCache.get(cacheKey);
  if (cached) return cached;
  const tileWidth = Math.max(GRID_PATTERN_MIN_PERIOD, Math.round(periodPx));
  const tile = createGridTileCanvas(tileWidth, 1);
  if (!tile) return null;
  const tileContext = tile.getContext("2d") as CanvasRenderingContext2D | null;
  if (!tileContext) return null;
  tileContext.clearRect(0, 0, tileWidth, 1);
  tileContext.fillStyle = color;
  tileContext.fillRect(0, 0, Math.max(1, Math.round(inkPx)), 1);
  const pattern = context.createPattern(tile as CanvasImageSource, "repeat");
  if (pattern) contextCache.set(cacheKey, pattern);
  return pattern;
}

function createGridTileCanvas(width: number, height: number): HTMLCanvasElement | OffscreenCanvas | null {
  if (typeof OffscreenCanvas === "function") return new OffscreenCanvas(width, height);
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return null;
}

export class NativePriceAxis implements ISeriesPrimitive<Time> {
  private series: ISeriesApi<SeriesType> | null = null;
  private requestUpdate: (() => void) | null = null;
  private readonly gridRenderer: IPrimitivePaneRenderer;
  private readonly labelRenderer: IPrimitivePaneRenderer;
  private readonly gridViews: readonly IPrimitivePaneView[];
  private readonly labelViews: readonly IPrimitivePaneView[];
  /**
   * Last step this axis resolved, kept across frames so the hysteresis band has
   * something to hold on to. Reset when the series is detached.
   */
  private activeStep: number | null = null;

  readTheme: () => NativePriceAxisTheme;
  readPrecision: () => number;

  constructor(readTheme: () => NativePriceAxisTheme, readPrecision: () => number) {
    this.readTheme = readTheme;
    this.readPrecision = readPrecision;
    this.gridRenderer = { draw: (target) => {
      const series = this.series;
      if (!series || !this.readTheme().showGrid) return;
      target.useMediaCoordinateSpace(({ context, mediaSize }) => {
        const ticks = this.visibleTicks(series, mediaSize.height);
        if (!ticks.length) return;
        const theme = this.readTheme();
        const [ink, gap] = theme.gridDash;
        const period = Math.max(GRID_PATTERN_MIN_PERIOD, Math.round(ink + gap));
        // A solid tile through createPattern paints the same horizontal ink as
        // the per-dash fillRect loop it replaces, at one fill per grid line.
        const pattern = buildGridPattern(context, theme.gridColor, Math.max(1, Math.round(ink)), period);
        context.save();
        context.fillStyle = pattern ?? theme.gridColor;
        const width = mediaSize.width;
        for (const tick of ticks) {
          const y = series.priceToCoordinate(tick.price);
          if (y === null || !Number.isFinite(y)) continue;
          const row = Math.round(y);
          if (pattern) {
            context.fillRect(0, row, width, 1);
          } else {
            // No canvas tile available (exotic host): fall back to the exact
            // per-dash loop so the grid still renders identically.
            for (let x = 0; x < width; x += period) {
              context.fillRect(x, row, Math.max(1, Math.round(ink)), 1);
            }
          }
        }
        context.restore();
      });
    } };
    this.labelRenderer = { draw: (target) => {
      const series = this.series;
      if (!series || !this.readTheme().showLabels) return;
      target.useMediaCoordinateSpace(({ context, mediaSize }) => {
        const ticks = this.visibleTicks(series, mediaSize.height);
        if (!ticks.length) return;
        const theme = this.readTheme();
        context.save();
        context.fillStyle = theme.labelColor;
        const font = `${theme.fontSize}px ${theme.fontFamily}`;
        const side = theme.side ?? "right";
        const x = side === "left" ? LABEL_OUTER_PADDING : mediaSize.width - LABEL_OUTER_PADDING;
        context.textAlign = side;
        context.textBaseline = "middle";
        for (const tick of ticks) {
          const y = series.priceToCoordinate(tick.price);
          if (y === null || !isPriceLabelVisible(y, mediaSize.height, theme.fontSize)) continue;
          context.font = tick.major ? `bold ${font}` : font;
          context.fillText(tick.text, x, Math.round(y) + 0.5);
        }
        context.restore();
      });
    } };
    this.gridViews = [{ zOrder: () => "bottom", renderer: () => this.gridRenderer }];
    // Lightweight Charts draws crosshair labels on its top axis canvas after
    // the normal axis views; keeping these static labels in the normal layer
    // prevents them from covering a nearby crosshair or current-price label.
    this.labelViews = [{ zOrder: () => "normal", renderer: () => this.labelRenderer }];
  }

  /**
   * Ticks for the currently visible price range.
   *
   * Shared by the grid and the label renderer, and the single place `activeStep`
   * advances: both renderers run per frame, so resolving the step here keeps the
   * grid and labels on the same step and lets the hysteresis see the previous
   * frame's choice.
   */
  private visibleTicks(series: ISeriesApi<SeriesType>, paneHeight: number): NativePriceAxisTick[] {
    const top = series.coordinateToPrice(0);
    const bottom = series.coordinateToPrice(paneHeight);
    if (top === null || bottom === null) return [];
    const min = Math.min(top, bottom);
    const max = Math.max(top, bottom);
    if (max <= min) return [];
    const result = buildPriceTicks(
      min,
      max,
      paneHeight / (max - min),
      this.readPrecision(),
      this.activeStep,
    );
    this.activeStep = result.step;
    return result.ticks;
  }

  attached({ series, requestUpdate }: SeriesAttachedParameter<Time>): void {
    this.series = series as ISeriesApi<SeriesType>;
    this.requestUpdate = requestUpdate;
  }

  detached(): void {
    this.series = null;
    this.requestUpdate = null;
    // A re-attached axis starts from a clean nearest-step choice.
    this.activeStep = null;
  }

  refresh(): void {
    this.requestUpdate?.();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.gridViews;
  }

  priceAxisPaneViews(): readonly IPrimitivePaneView[] {
    return this.labelViews;
  }
}

const attachedAxes = new WeakMap<ISeriesApi<SeriesType>, NativePriceAxis>();

/**
 * Attaches the custom price axis to a series once and keeps its readers fresh.
 * Cheap to call on every presentation update.
 */
export function ensureNativePriceAxis(
  series: ISeriesApi<SeriesType>,
  readTheme: () => NativePriceAxisTheme,
  readPrecision: () => number,
): NativePriceAxis {
  let axis = attachedAxes.get(series);
  if (!axis) {
    axis = new NativePriceAxis(readTheme, readPrecision);
    series.attachPrimitive(axis);
    attachedAxes.set(series, axis);
  } else {
    axis.readTheme = readTheme;
    axis.readPrecision = readPrecision;
  }
  axis.refresh();
  return axis;
}
