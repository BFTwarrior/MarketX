import { withAlpha } from "./chartStyleTransforms";

/** TradingView's measured plain-line fallback and fixed step-line colors. */
const STYLE_LINE_COLOR = "#2962ff";
const STYLE_STEP_COLOR = "#f23687";
const AREA_FILL_TOP_ALPHA = 0.25;
const AREA_FILL_BOTTOM_ALPHA = 0.06;

/**
 * Options whose colors follow the chart appearance setting. The plain line and
 * step line retain their measured TradingView colors; the caller adds its own
 * interpolation options for stepLine.
 */
export function lineStyleSeriesOptions(
  style: "line" | "lineWithMarkers" | "stepLine" | "area",
  lineColor: string,
) {
  switch (style) {
    case "line":
      return { color: STYLE_LINE_COLOR, lineWidth: 2 as const };
    case "lineWithMarkers":
      return {
        color: lineColor,
        lineWidth: 2 as const,
        pointMarkersVisible: true,
        pointMarkersRadius: 2,
      };
    case "stepLine":
      return { color: STYLE_STEP_COLOR, lineWidth: 2 as const };
    case "area":
      return {
        lineColor,
        topColor: withAlpha(lineColor, AREA_FILL_TOP_ALPHA),
        bottomColor: withAlpha(lineColor, AREA_FILL_BOTTOM_ALPHA),
      };
  }
}
