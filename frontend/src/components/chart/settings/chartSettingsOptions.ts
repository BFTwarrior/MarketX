import type {
  ColorType,
  CrosshairMode,
  LineStyle,
  PriceScaleMode,
  CandlestickStyleOptions,
  ChartOptionsImpl,
  DeepPartial,
  IChartApi,
  ISeriesApi,
  Time,
} from "lightweight-charts";
import type { ChartSettings } from "@/store/chartSettingsModel";
import type { Theme } from "@/store/uiStore";
import { chartColors } from "../chartTheme";
import {
  LIGHT_PRICE_SCALE_MIN_WIDTH,
  PRICE_SCALE_MIN_WIDTH,
  PRICE_SCALE_TICK_MARK_DENSITY,
} from "../chartVisualProfile";
import { chartPriceScaleSide } from "../chartPriceScaleSide";
import { resolveOpaqueChartBackground } from "../chartPaneHudColors";

// Keep runtime enum values local so Node's CommonJS unit-test build does not
// attempt to require Lightweight Charts v5, which is ESM-only.
const COLOR_TYPE: Record<"solid" | "gradient", ColorType> = {
  solid: "solid" as ColorType.Solid,
  gradient: "gradient" as ColorType.VerticalGradient,
};
const CROSSHAIR_MODE: Record<"normal" | "hidden", CrosshairMode> = {
  normal: 0,
  hidden: 2,
};
const PRICE_SCALE_MODE: Record<"normal" | "log" | "percent", PriceScaleMode> = {
  normal: 0,
  log: 1,
  percent: 2,
};
const LINE_STYLE: Record<"solid" | "dashed" | "dotted", LineStyle> = {
  solid: 0,
  dashed: 2,
  // Lightweight Charts' Dotted pattern is only 1px on / 1px off and reads as
  // a continuous hairline at normal chart zoom. SparseDotted keeps the grid
  // visibly dotted like TradingView. This mapping serves the grid; the
  // crosshair derives its own mapping below.
  dotted: 4 as LineStyle.SparseDotted,
};

// The crosshair deliberately does NOT share the grid's dash mapping. TradingView
// draws the crosshair with a long dash (measured 5px ink / 6px gap on the
// reference screenshot); `Dashed` is only `[2w, 2w]`, which rasterises to a
// 2px on / 2px off speckle that reads as dotted instead of dashed.
// `LargeDashed` is `[6w, 6w]` — the library's closest match. Only the "dashed"
// entry differs, so "solid" and "dotted" keep their existing look.
const CROSSHAIR_LINE_STYLE: Record<"solid" | "dashed" | "dotted", LineStyle> = {
  ...LINE_STYLE,
  dashed: 3 as LineStyle.LargeDashed,
};

export interface ChartSettingsOptions {
  chart: DeepPartial<ChartOptionsImpl<Time>>;
  candles: Pick<
    CandlestickStyleOptions,
    | "upColor"
    | "downColor"
    | "borderVisible"
    | "borderUpColor"
    | "borderDownColor"
    | "wickVisible"
    | "wickUpColor"
    | "wickDownColor"
  >;
}

const SCALE_MODE: Record<ChartSettings["scales"]["mode"], PriceScaleMode> = {
  ...PRICE_SCALE_MODE,
  base100: 3 as PriceScaleMode,
};

const DEFAULT_GRID_COLOR = "#202938";
const DEFAULT_LIGHT_GRID_COLOR = "#dfe3ea";
const DEFAULT_DARK_TEXT_COLOR = "#b8c3d4";
const DEFAULT_LIGHT_TEXT_COLOR = "#475467";
const DEFAULT_DARK_BACKGROUND = "#0b1220";

function scaleMargins(settings: ChartSettings) {
  return {
    top: settings.appearance.marginTop / 100,
    bottom: settings.appearance.marginBottom / 100,
  };
}

/**
 * The colour the chart canvas is actually painted with.
 *
 * `appearance.backgroundColor` uses a sentinel: the historical default
 * `#0b1220` (and the light `#ffffff` entry) mean "follow the theme", while any
 * other value is a canvas the user chose. Transparent custom colours are
 * composited over the theme's opaque chart surface here, so canvas and HUD use
 * the same deterministic painted colour.
 */
export function resolveChartBackgroundColor(settings: ChartSettings, theme: Theme): string {
  const configured = settings.appearance.backgroundColor;
  const themeBackground = chartColors(theme).background;
  if (configured === DEFAULT_DARK_BACKGROUND || configured === "#ffffff") {
    return themeBackground;
  }
  return resolveOpaqueChartBackground(configured, themeBackground) ?? configured;
}

function colorWithOpacity(color: string, opacity: number): string {
  const hex = color.match(/^#([0-9a-f]{6})$/i);
  const rgb = color.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  const alpha = Math.max(0, Math.min(1, opacity));
  if (hex) {
    const red = Number.parseInt(hex[1].slice(0, 2), 16);
    const green = Number.parseInt(hex[1].slice(2, 4), 16);
    const blue = Number.parseInt(hex[1].slice(4, 6), 16);
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
  }
  if (!rgb) return color;
  return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${Number(rgb[4] ?? 1) * alpha})`;
}

function axisOptions(settings: ChartSettings, theme: Theme, visible: boolean) {
  const colors = chartColors(theme);
  return {
    visible,
    mode: SCALE_MODE[settings.scales.mode],
    invertScale: settings.scales.scaleInverted,
    borderColor: colors.border,
    borderVisible: settings.scales.axisBorderVisible,
    // TradingView prints the price axis in the same near-black as the time axis
    // (measured #0f0f0f). This adapter runs after chart creation, so leaving the
    // muted slate here would silently override the price-scale options.
    textColor: colors.text,
    minimumWidth: theme === "light" ? LIGHT_PRICE_SCALE_MIN_WIDTH : PRICE_SCALE_MIN_WIDTH,
    ticksVisible: settings.scales.axisTicksVisible,
    entireTextOnly: settings.scales.noOverlapLabels,
    scaleMargins: scaleMargins(settings),
    tickMarkDensity: PRICE_SCALE_TICK_MARK_DENSITY,
  };
}

/**
 * Translate the settings that lightweight-charts can render directly.
 * App-owned status, trading, alerts, event markers, and horizontal margins
 * are intentionally applied by their owning React layers, not this adapter.
 */
export function buildChartSettingsOptions(
  settings: ChartSettings,
  theme: Theme = "dark",
  gridVisible = true,
): ChartSettingsOptions {
  const axisVisible = settings.scales.priceLabelsVisible;
  const showLeft = axisVisible && settings.scales.axisPosition === "left";
  const showRight = axisVisible && settings.scales.axisPosition !== "left";
  const candleColors = settings.symbol.bodyVisible
    ? settings.symbol.body
    : { up: "rgba(0, 0, 0, 0)", down: "rgba(0, 0, 0, 0)" };
  const colors = chartColors(theme);
  const themeGrid = colors.grid;
  const themeVertGrid = colors.vertGrid;
  const isDefaultGrid = (color: string) => color === DEFAULT_GRID_COLOR || color === DEFAULT_LIGHT_GRID_COLOR;
  const verticalGridColor = isDefaultGrid(settings.appearance.vertGridColor)
    ? themeVertGrid
    : settings.appearance.vertGridColor;
  const horizontalGridColor = isDefaultGrid(settings.appearance.horzGridColor)
    ? themeGrid
    : settings.appearance.horzGridColor;
  const backgroundColor = resolveChartBackgroundColor(settings, theme);
  const textColor = settings.appearance.textColor === DEFAULT_DARK_TEXT_COLOR || settings.appearance.textColor === DEFAULT_LIGHT_TEXT_COLOR
    ? chartColors(theme).text
    : settings.appearance.textColor;

  return {
    chart: {
      handleScale: settings.scales.scalePriceOnly
        ? { axisPressedMouseMove: { price: true, time: false } }
        : { axisPressedMouseMove: true },
      layout: {
        background: {
          type: settings.appearance.backgroundStyle === "gradient"
            ? COLOR_TYPE.gradient
            : COLOR_TYPE.solid,
          color: backgroundColor,
          // The current model exposes one background color. Reusing it for
          // both gradient stops keeps the setting deterministic until the UI
          // offers separate top and bottom colors.
          ...(settings.appearance.backgroundStyle === "gradient"
            ? { color2: backgroundColor }
            : {}),
        },
        textColor,
        fontSize: settings.appearance.textSize,
      },
      grid: {
        vertLines: {
          visible: gridVisible && settings.appearance.vertGridVisible,
          color: colorWithOpacity(verticalGridColor || themeGrid, settings.appearance.vertGridOpacity),
          style: LINE_STYLE[settings.appearance.vertGridStyle],
        },
        horzLines: {
          visible: gridVisible && settings.appearance.horzGridVisible,
          color: colorWithOpacity(horizontalGridColor || themeGrid, settings.appearance.horzGridOpacity),
          style: LINE_STYLE[settings.appearance.horzGridStyle],
        },
      },
      crosshair: {
        mode: settings.appearance.crosshairVisible ? CROSSHAIR_MODE.normal : CROSSHAIR_MODE.hidden,
        vertLine: {
          color: colorWithOpacity(settings.appearance.crosshairColor, settings.appearance.crosshairOpacity),
          width: settings.appearance.crosshairWidth as 1 | 2 | 3 | 4,
          style: CROSSHAIR_LINE_STYLE[settings.appearance.crosshairStyle],
        },
        horzLine: {
          color: colorWithOpacity(settings.appearance.crosshairColor, settings.appearance.crosshairOpacity),
          width: settings.appearance.crosshairWidth as 1 | 2 | 3 | 4,
          style: CROSSHAIR_LINE_STYLE[settings.appearance.crosshairStyle],
        },
      },
      leftPriceScale: axisOptions(settings, theme, showLeft),
      rightPriceScale: axisOptions(settings, theme, showRight),
      // Series added without an explicit priceScaleId attach to the visible
      // default scale, so keep that in step with the configured axis side.
      defaultVisiblePriceScaleId: chartPriceScaleSide(settings.scales.axisPosition),
      timeScale: {
        rightOffset: settings.appearance.marginRight,
        uniformDistribution: false,
        // TradingView intraday ticks (e.g. "15:00") and compact localized month/year labels
        // fit within 5 chars (~50-53px), preventing Lightweight Charts' default
        // 8-char (80-85px) floor from skipping straight to 3h/6h (230px+) gaps.
        tickMarkMaxCharacterLength: 5,
      },
    },
    candles: {
      upColor: candleColors.up,
      downColor: candleColors.down,
      borderVisible: settings.symbol.borderVisible,
      borderUpColor: settings.symbol.border.up,
      borderDownColor: settings.symbol.border.down,
      wickVisible: settings.symbol.wickVisible,
      wickUpColor: settings.symbol.wick.up,
      wickDownColor: settings.symbol.wick.down,
    },
  };
}

// Reapplying the same right offset after a pan snaps the axis back to realtime.
// Track the user's setting per chart, separately from its live scroll position.
const appliedRightMargins = new WeakMap<IChartApi, number>();

export function applyChartSettingsToChart(
  chart: IChartApi,
  candleSeries: ISeriesApi<"Candlestick">,
  settings: ChartSettings,
  theme: Theme = "dark",
  gridVisible = true,
): void {
  const options = buildChartSettingsOptions(settings, theme, gridVisible);
  const margin = settings.appearance.marginRight;
  if (options.chart.timeScale && appliedRightMargins.get(chart) === margin) {
    delete options.chart.timeScale.rightOffset;
  }
  chart.applyOptions(options.chart);
  appliedRightMargins.set(chart, margin);
  candleSeries.applyOptions({
    ...effectiveCandleOptions(settings.symbol.style, options.candles, settings.symbol.body.up, settings.symbol.body.down),
    priceLineVisible: settings.scales.currentPriceLineVisible,
  });
}

const TRANSPARENT = "rgba(0, 0, 0, 0)";

/**
 * Resolve the main candlestick series' paint options for the active chart
 * style. This is the single writer of the main series colours: overlay styles
 * keep the series alive (hit-testing, price lines, coordinate conversion) but
 * transparent, hollow candles restyle it in place, and everything else paints
 * the configured candle colours. Keeping this in the settings applier stops
 * the presentation refresh from repainting solid candles over the overlay
 * (observed as "bars style renders as candles").
 */
export function effectiveCandleOptions(
  style: ChartSettings["symbol"]["style"],
  candles: ChartSettingsOptions["candles"],
  bodyUp: string,
  bodyDown: string,
): ChartSettingsOptions["candles"] {
  if (style === "hollowCandles") {
    return {
      ...candles,
      upColor: TRANSPARENT,
      downColor: bodyDown,
      borderUpColor: bodyUp,
      borderDownColor: bodyDown,
      wickUpColor: bodyUp,
      wickDownColor: bodyDown,
    };
  }
  if (style === "candles") return candles;
  return {
    ...candles,
    upColor: TRANSPARENT,
    downColor: TRANSPARENT,
    borderUpColor: TRANSPARENT,
    borderDownColor: TRANSPARENT,
    wickUpColor: TRANSPARENT,
    wickDownColor: TRANSPARENT,
  };
}
