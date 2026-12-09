import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";

/**
 * Pixel-uniform vertical grid renderer for TradingView parity across all
 * instruments and timeframes.
 *
 * Lightweight Charts draws native vertical grid lines only at calendar time
 * scale marks. Instruments with session or weekend gaps (FX, equities, futures)
 * can trigger tick collisions or irregular calendar intervals, making vertical
 * grid spacing much sparser than 24/7 crypto pairs.
 *
 * This primitive mirrors `NativePriceAxis`: it computes a clean bar-index step
 * from the active `barSpacing` (targeting >= 80px between vertical lines with a
 * hysteresis deadband to prevent zoom-boundary chatter) and paints crisp 1px
 * vertical lines using a cached `CanvasPattern`.
 */

const BAR_STEPS = [
  1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 24, 30, 40, 50, 60, 80, 100, 120, 150,
  200, 240, 300, 400, 500, 600, 800, 1000,
] as const;

/** Minimum pixel gap between vertical grid lines across all symbols/timeframes. */
export const MIN_VERT_GRID_GAP_PX = 80;

/** Extra pixel headroom a finer step must clear before replacing a coarser one. */
const STEP_UP_DEADBAND_PX = 14;

/** Minimum tile period, guards the pattern against a zero-height tile. */
const GRID_PATTERN_MIN_PERIOD = 1;

export type NativeTimeGridStyle = "solid" | "dashed" | "dotted";

export interface NativeTimeGridTheme {
  gridColor: string;
  /** Ink/gap in px for the vertical grid, e.g. [1, 3] for TradingView dotted. */
  gridDash: readonly [number, number];
  showGrid: boolean;
}

export function resolveNativeVerticalGrid(
  grid: { visible?: boolean; color?: string } | undefined,
  style: NativeTimeGridStyle,
): NativeTimeGridTheme {
  const gridDash: Record<NativeTimeGridStyle, readonly [number, number]> = {
    solid: [1, 0],
    dashed: [2, 2],
    dotted: [1, 3],
  };
  return {
    gridColor: grid?.color ?? "#d5d5d5",
    gridDash: gridDash[style],
    showGrid: grid?.visible ?? false,
  };
}

/**
 * Finest bar-index step whose pixel gap meets `minGapPx` (80px default).
 * Depends solely on `barSpacing`, so crypto, FX, and equities share identical
 * vertical grid density at any zoom level.
 */
export function resolveVerticalGridBarStep(
  barSpacing: number,
  minGapPx = MIN_VERT_GRID_GAP_PX,
): number {
  if (!Number.isFinite(barSpacing) || barSpacing <= 0) return 15;
  for (const step of BAR_STEPS) {
    if (step * barSpacing + 1e-9 >= minGapPx) return step;
  }
  return Math.max(1000, Math.ceil(minGapPx / barSpacing));
}

/**
 * Bar-step selection with asymmetric hysteresis above `minGapPx` to eliminate
 * vertical gridline flicker during smooth wheel/pinch zooming.
 */
export function resolveHystereticBarStep(
  barSpacing: number,
  previousStep: number | null,
  minGapPx = MIN_VERT_GRID_GAP_PX,
): number {
  if (!Number.isFinite(barSpacing) || barSpacing <= 0) return 15;
  if (previousStep === null || !Number.isFinite(previousStep) || previousStep <= 0) {
    return resolveVerticalGridBarStep(barSpacing, minGapPx);
  }
  if (previousStep * barSpacing + 1e-9 < minGapPx) {
    return resolveVerticalGridBarStep(barSpacing, minGapPx);
  }
  const finer = resolveVerticalGridBarStep(barSpacing, minGapPx + STEP_UP_DEADBAND_PX);
  return finer < previousStep ? finer : previousStep;
}

/**
 * Builds snapped logical bar indices for `[from, to]` at the resolved bar step.
 */
export function buildVerticalGridIndices(
  from: number,
  to: number,
  barSpacing: number,
  previousStep: number | null = null,
  minGapPx = MIN_VERT_GRID_GAP_PX,
): { indices: number[]; step: number } {
  const step = resolveHystereticBarStep(barSpacing, previousStep, minGapPx);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) {
    return { indices: [], step };
  }
  const first = Math.ceil(from / step) * step;
  const indices: number[] = [];
  for (let idx = first, guard = 0; idx <= to + 1e-6 && guard < 400; idx += step, guard += 1) {
    indices.push(idx);
  }
  return { indices, step };
}

const verticalPatternCache = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasPattern>>();

function createVerticalTileCanvas(width: number, height: number): HTMLCanvasElement | OffscreenCanvas | null {
  if (typeof OffscreenCanvas === "function") return new OffscreenCanvas(width, height);
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return null;
}

function buildVerticalGridPattern(
  context: CanvasRenderingContext2D,
  color: string,
  inkPx: number,
  periodPx: number,
): CanvasPattern | null {
  const cacheKey = `${color}|${inkPx}|${periodPx}`;
  let contextCache = verticalPatternCache.get(context);
  if (!contextCache) {
    contextCache = new Map<string, CanvasPattern>();
    verticalPatternCache.set(context, contextCache);
  }
  const cached = contextCache.get(cacheKey);
  if (cached) return cached;
  const tileHeight = Math.max(GRID_PATTERN_MIN_PERIOD, Math.round(periodPx));
  const tile = createVerticalTileCanvas(1, tileHeight);
  if (!tile) return null;
  const tileContext = tile.getContext("2d") as CanvasRenderingContext2D | null;
  if (!tileContext) return null;
  tileContext.clearRect(0, 0, 1, tileHeight);
  tileContext.fillStyle = color;
  tileContext.fillRect(0, 0, 1, Math.max(1, Math.round(inkPx)));
  const pattern = context.createPattern(tile as CanvasImageSource, "repeat");
  if (pattern) contextCache.set(cacheKey, pattern);
  return pattern;
}

export class NativeTimeGrid implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private requestUpdate: (() => void) | null = null;
  private readonly gridRenderer: IPrimitivePaneRenderer;
  private readonly gridViews: readonly IPrimitivePaneView[];
  private activeStep: number | null = null;

  readTheme: () => NativeTimeGridTheme;

  constructor(readTheme: () => NativeTimeGridTheme) {
    this.readTheme = readTheme;
    this.gridRenderer = {
      draw: (target) => {
        const chart = this.chart;
        const theme = this.readTheme();
        if (!chart || !theme.showGrid) return;
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          const timeScale = chart.timeScale();
          const logicalRange = timeScale.getVisibleLogicalRange();
          if (!logicalRange || mediaSize.width <= 0 || mediaSize.height <= 0) return;
          const visibleBars = logicalRange.to - logicalRange.from;
          if (!Number.isFinite(visibleBars) || visibleBars <= 0) return;
          const barSpacing = mediaSize.width / visibleBars;
          const { indices, step } = buildVerticalGridIndices(
            logicalRange.from,
            logicalRange.to,
            barSpacing,
            this.activeStep,
          );
          this.activeStep = step;
          if (indices.length === 0) return;

          const [ink, gap] = theme.gridDash;
          const period = Math.max(GRID_PATTERN_MIN_PERIOD, Math.round(ink + gap));
          const pattern = buildVerticalGridPattern(
            context,
            theme.gridColor,
            Math.max(1, Math.round(ink)),
            period,
          );
          context.save();
          context.fillStyle = pattern ?? theme.gridColor;
          const height = mediaSize.height;
          for (const logicalIndex of indices) {
            const x = timeScale.logicalToCoordinate(logicalIndex as Logical);
            if (x === null || !Number.isFinite(x)) continue;
            const col = Math.round(x);
            if (col < 0 || col > mediaSize.width) continue;
            if (pattern) {
              context.fillRect(col, 0, 1, height);
            } else {
              for (let y = 0; y < height; y += period) {
                context.fillRect(col, y, 1, Math.max(1, Math.round(ink)));
              }
            }
          }
          context.restore();
        });
      },
    };
    this.gridViews = [{ zOrder: () => "bottom", renderer: () => this.gridRenderer }];
  }

  attached({ chart, requestUpdate }: SeriesAttachedParameter<Time>): void {
    this.chart = chart as IChartApi;
    this.requestUpdate = requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.requestUpdate = null;
    this.activeStep = null;
  }

  refresh(): void {
    this.requestUpdate?.();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.gridViews;
  }
}

const attachedTimeGrids = new WeakMap<ISeriesApi<SeriesType>, NativeTimeGrid>();

/**
 * Attaches the pixel-uniform vertical grid primitive to a series once and keeps
 * its theme reader synchronized on presentation updates.
 */
export function ensureNativeTimeGrid(
  series: ISeriesApi<SeriesType>,
  readTheme: () => NativeTimeGridTheme,
): NativeTimeGrid {
  let grid = attachedTimeGrids.get(series);
  if (!grid) {
    grid = new NativeTimeGrid(readTheme);
    series.attachPrimitive(grid);
    attachedTimeGrids.set(series, grid);
  } else {
    grid.readTheme = readTheme;
  }
  grid.refresh();
  return grid;
}
