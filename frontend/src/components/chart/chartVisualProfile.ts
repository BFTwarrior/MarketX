import {
  type AutoscaleInfo,
  type ColorType,
  type CrosshairMode,
  type DeepPartial,
  type GridOptions,
  type LineStyle,
  type PriceScaleOptions,
  type TimeScaleOptions,
} from "lightweight-charts";
import type { Theme } from "@/store/uiStore";
import type { IndicatorSeries, Timeframe } from "@/types";
import type { AppLanguage } from "../../i18n/localization";
import { DEFAULT_BAR_SPACING, chartColors, makeTickMarkFormatter } from "./chartTheme";
import { formatPriceLabel } from "../../utils/priceLabel";

// Keep this policy module runtime-independent from Lightweight Charts. Version
// 5 is ESM-only, while the pure Node regression suite compiles these helpers to
// CommonJS. These are the documented stable enum wire values.
const COLOR_TYPE_SOLID = "solid" as ColorType.Solid;
const CROSSHAIR_MODE_NORMAL = 0 as CrosshairMode.Normal;
const LINE_STYLE_DOTTED = 1 as LineStyle.Dotted;
const LINE_STYLE_GRID_DOTTED = 4 as LineStyle.SparseDotted;
// TradingView draws its crosshair with a long dash — measured on the reference
// screenshot as 5px ink / 6px gap. Lightweight Charts' `Dashed` is only
// `[2w, 2w]`, which rasterises to a 2px on / 2px off speckle that reads as a
// dotted line rather than a dashed one (the user's "make the crosshair dashed"). `LargeDashed`
// is `[6w, 6w]`, the library's closest match to the measured 5px / 6px.
const LINE_STYLE_CROSSHAIR_DASHED = 3 as LineStyle.LargeDashed;

export const RIGHT_OFFSET_BARS = 8;
export const MIN_BAR_SPACING = 1.5;
export const PRICE_SCALE_MIN_WIDTH = 74;
export const LIGHT_PRICE_SCALE_MIN_WIDTH = 72;
/**
 * TradingView's chart font stack. The previous "Inter, Segoe UI, system-ui"
 * resolved to Segoe UI wherever Inter is not installed, and that is the stiff,
 * dated face the user compared unfavourably with TradingView's axis labels.
 */
export const CHART_FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif';
/**
 * Historical density knob. Lightweight Charts 5.2 ignores it for the price
 * scale (verified: 1.8 and 4.5 produce identical 65px spacing), which is why
 * the static price labels are painted by `nativePriceAxis.ts` instead. Kept so
 * indicator panes and the time scale keep an explicit value.
 */
export const PRICE_SCALE_TICK_MARK_DENSITY = 3;
export const MAIN_PRICE_SCALE_MARGINS = { top: 0.08, bottom: 0.08 } as const;
export const INDICATOR_PANE_HEIGHT = 124;
export const VOLUME_TYPICAL_BAR_FRACTION = 0.25;
const MIN_VOLUME_SCALE_SAMPLES = 5;

export function indicatorSeriesPriceFormatOptions(series: IndicatorSeries) {
  const type = series.valueFormat;
  if (type === "volume" || type === "percent") {
    return {
      priceFormat: {
        type,
        ...(series.precision == null
          ? {}
          : { precision: series.precision, minMove: 1 / 10 ** series.precision }),
      },
    };
  }
  if (series.precision == null) return {};
  return {
    priceFormat: {
      type: "price" as const,
      precision: series.precision,
      minMove: 1 / 10 ** series.precision,
    },
  };
}

/**
 * Reserve stable headroom for volume panes based on the typical visible bar.
 * A quiet symbol whose largest bar is only slightly above its median should
 * not render as a solid wall, while genuine spikes remain fully visible.
 */
export function volumeScaleCeiling(points: readonly { value: number }[]): number | undefined {
  const values = points
    .map((point) => point.value)
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((left, right) => left - right);
  if (values.length < MIN_VOLUME_SCALE_SAMPLES) return undefined;
  const middle = Math.floor(values.length / 2);
  const median = values.length % 2 === 0
    ? (values[middle - 1] + values[middle]) / 2
    : values[middle];
  return median / VOLUME_TYPICAL_BAR_FRACTION;
}

export function volumeAutoscaleInfo(
  original: AutoscaleInfo | null,
  ceiling: number | undefined,
): AutoscaleInfo | null {
  if (!original?.priceRange || ceiling == null || !Number.isFinite(ceiling)) return original;
  return {
    ...original,
    priceRange: {
      minValue: Math.min(0, original.priceRange.minValue),
      maxValue: Math.max(ceiling, original.priceRange.maxValue),
    },
  };
}

export function getDefaultBarSpacing(_timeframe: Timeframe): number {
  return DEFAULT_BAR_SPACING;
}

export function timeScaleDefaults(timeframe: Timeframe) {
  return {
    rightOffset: RIGHT_OFFSET_BARS,
    barSpacing: getDefaultBarSpacing(timeframe),
    minBarSpacing: MIN_BAR_SPACING,
  };
}

export function mainPriceScaleOptions(theme: Theme): DeepPartial<PriceScaleOptions> {
  const colors = chartColors(theme);
  return {
    borderColor: colors.border,
    // TradingView draws NO vertical line between the plot and the price axis —
    // the axis reads as part of the chart. Our full-height border was the
    // "boundary" the user saw, so it stays off here and in the settings
    // adapter's default (`scales.axisBorderVisible`).
    borderVisible: false,
    scaleMargins: MAIN_PRICE_SCALE_MARGINS,
    entireTextOnly: true,
    ticksVisible: false,
    minimumWidth: theme === "light" ? LIGHT_PRICE_SCALE_MIN_WIDTH : PRICE_SCALE_MIN_WIDTH,
    tickMarkDensity: PRICE_SCALE_TICK_MARK_DENSITY,
    // TradingView prints the price axis in the same near-black as the time axis
    // (measured #0f0f0f); the muted slate read as washed out beside it.
    textColor: colors.text,
  };
}

export function panePriceScaleOptions(theme: Theme): DeepPartial<PriceScaleOptions> {
  const colors = chartColors(theme);
  return {
    borderColor: colors.border,
    borderVisible: false,
    entireTextOnly: true,
    ticksVisible: false,
    minimumWidth: theme === "light" ? LIGHT_PRICE_SCALE_MIN_WIDTH : PRICE_SCALE_MIN_WIDTH,
    tickMarkDensity: PRICE_SCALE_TICK_MARK_DENSITY,
    textColor: colors.text,
  };
}

export function timeScaleOptions(
  theme: Theme,
  timeframe: Timeframe,
  timeZone?: string,
  language: AppLanguage = "en",
): DeepPartial<TimeScaleOptions> {
  return {
    ...timeScaleRuntimeOptions(theme, timeZone, language),
    ...timeScaleDefaults(timeframe),
  };
}

/**
 * Time-scale presentation options that are safe to reapply to a live chart.
 *
 * Viewport defaults deliberately live in `timeScaleOptions()` for chart
 * creation and in `ChartViewportController.reset()` for market changes. A
 * runtime theme/time-format update must not mutate bar spacing or right offset
 * ahead of the controller's single market-change transaction.
 */
export function timeScaleRuntimeOptions(
  theme: Theme,
  timeZone?: string,
  language: AppLanguage = "en",
): DeepPartial<TimeScaleOptions> {
  const colors = chartColors(theme);
  return {
    borderColor: colors.border,
    borderVisible: true,
    minimumHeight: theme === "light" ? 28 : 0,
    timeVisible: true,
    secondsVisible: false,
    // TradingView time/date labels fit within 5 chars (~50-53px), preventing
    // Lightweight Charts' default 8-char (80-85px) floor from widening gaps.
    tickMarkMaxCharacterLength: 5,
    tickMarkFormatter: makeTickMarkFormatter(timeZone, language),
    fixLeftEdge: false,
    fixRightEdge: false,
    lockVisibleTimeRangeOnResize: true,
    rightBarStaysOnScroll: true,
    shiftVisibleRangeOnNewBar: true,
    allowShiftVisibleRangeOnWhitespaceReplacement: false,
    ticksVisible: false,
    // Keep uniformDistribution off so market-session or weekend gaps (e.g. FX/stocks)
    // skip only the colliding mark instead of aborting entire finer tick tiers and
    // making vertical gridlines overly sparse.
    uniformDistribution: false,
  };
}

export function gridOptions(
  theme: Theme,
  visible: boolean,
): DeepPartial<GridOptions> {
  const colors = chartColors(theme);
  const vertColor = visible ? colors.vertGrid : "rgba(0,0,0,0)";
  const horzColor = visible ? colors.grid : "rgba(0,0,0,0)";
  return {
    vertLines: { color: vertColor, style: LINE_STYLE_GRID_DOTTED },
    horzLines: { color: horzColor, style: LINE_STYLE_GRID_DOTTED },
  };
}

export function layoutOptions(theme: Theme, fontSize = theme === "light" ? 12 : 13) {
  const colors = chartColors(theme);
  return {
    background: { type: COLOR_TYPE_SOLID, color: colors.background },
    textColor: colors.text,
    fontFamily: CHART_FONT_FAMILY,
    fontSize,
    attributionLogo: false,
  };
}

export function transparentLayoutOptions(theme: Theme, fontSize = 10) {
  const colors = chartColors(theme);
  return {
    background: { type: COLOR_TYPE_SOLID, color: "transparent" },
    textColor: colors.text,
    fontFamily: CHART_FONT_FAMILY,
    fontSize,
    attributionLogo: false,
  };
}

export function crosshairOptions(theme: Theme) {
  const colors = chartColors(theme);
  return {
    mode: CROSSHAIR_MODE_NORMAL,
    vertLine: {
      color: colors.crosshair,
      width: 1 as const,
      style: LINE_STYLE_CROSSHAIR_DASHED,
      labelBackgroundColor: colors.timeLabelBg,
    },
    horzLine: {
      color: colors.crosshair,
      width: 1 as const,
      style: LINE_STYLE_CROSSHAIR_DASHED,
      labelBackgroundColor: colors.crosshairLabelBg,
    },
  };
}

export function candlestickOptions(theme: Theme, precision: number) {
  const colors = chartColors(theme);
  return {
    upColor: colors.bull,
    downColor: colors.bear,
    borderUpColor: colors.bull,
    borderDownColor: colors.bear,
    wickUpColor: colors.bull,
    wickDownColor: colors.bear,
    borderVisible: false,
    wickVisible: true,
    priceFormat: {
      // TradingView groups the thousands in every price it prints — the price
      // axis reads `82,160.0`, not `82160.0`. Lightweight Charts' built-in
      // "price" format never groups, which left our axis as `83000.00` while our
      // own last-price tag (which goes through `fmtPrice`) already read
      // `81,922.26`. A custom formatter puts the axis, the crosshair price label
      // and the tag on the same string. Scoped to the candle series on purpose:
      // `localization.priceFormatter` is chart-wide and would also rewrite the
      // indicator panes, whose values are not prices.
      type: "custom" as const,
      formatter: (price: number) => formatPriceLabel(price, precision),
      minMove: 1 / 10 ** precision,
    },
    priceLineVisible: true,
    priceLineWidth: 1 as const,
    priceLineStyle: LINE_STYLE_DOTTED,
    lastValueVisible: false,
  };
}

/**
 * Keep the live-price marker aligned with the candle body instead of the most
 * recent tick direction. A downtick above the candle open is still bullish,
 * and an uptick below the candle open is still bearish.
 */
export function currentPriceMarkerIsUp(
  price: number,
  candleOpen: number | null | undefined,
): boolean {
  return candleOpen == null ? true : price >= candleOpen;
}
