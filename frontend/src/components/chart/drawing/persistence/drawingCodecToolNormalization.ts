import type { Drawing } from "../../../../types/drawing";
import {
  REGRESSION_TREND_SOURCES,
  resolveRegressionTrendConfig,
} from "../../../../types/regressionTrend";
import { finite, type ValidatedDrawingPayload } from "./drawingCodecValidation";

function normalizeForecastSettings(drawing: Drawing, value: Record<string, unknown>, metadata: ValidatedDrawingPayload["metadata"]) {
  if (drawing.tool === "forecast") {
    // Position Forecast is a source/target line; older drawing payloads
    // stored an extra spread anchor from the former triangular projection.
    drawing.points = drawing.points.slice(0, 2);
    const normalizedDrawing = drawing as unknown as Record<string, unknown>;
    delete normalizedDrawing.forecastIntermediateTextColor;
    delete normalizedDrawing.forecastIntermediateBackgroundColor;
    const forecastColorFields = [
      "forecastSourceTextColor", "forecastSourceBackgroundColor", "forecastSourceBorderColor",
      "forecastTargetTextColor", "forecastTargetBackgroundColor", "forecastTargetBorderColor",
      "forecastSuccessTextColor", "forecastFailureTextColor",
      "forecastSuccessBackgroundColor", "forecastFailureBackgroundColor",
    ] as const;
    for (const field of forecastColorFields) {
      const color = value[field];
      const fallback = metadata.defaultProperties[field];
      drawing[field] = typeof color === "string" && color.length <= 64
        ? color
        : typeof fallback === "string" ? fallback : "#2962FF";
    }
    const transparency = value.forecastTransparency;
    drawing.forecastTransparency = finite(transparency)
      ? Math.max(0, Math.min(100, transparency))
      : 10;
    drawing.opacity = finite(value.opacity)
      ? Math.max(0, Math.min(1, value.opacity))
      : 1;
  } else {
    delete drawing.forecastSourceTextColor;
    delete drawing.forecastSourceBackgroundColor;
    delete drawing.forecastSourceBorderColor;
    delete drawing.forecastTargetTextColor;
    delete drawing.forecastTargetBackgroundColor;
    delete drawing.forecastTargetBorderColor;
    delete drawing.forecastSuccessTextColor;
    delete drawing.forecastFailureTextColor;
    delete drawing.forecastSuccessBackgroundColor;
    delete drawing.forecastFailureBackgroundColor;
    delete drawing.forecastTransparency;
  }

}
function normalizeRegressionSettings(drawing: Drawing, value: Record<string, unknown>) {
  if (drawing.tool === "regressionTrend") {
    Object.assign(drawing, resolveRegressionTrendConfig(value));
  }
  if (drawing.tool === "long" || drawing.tool === "short") {
    drawing.showPriceLabels = typeof value.showPriceLabels === "boolean"
      ? value.showPriceLabels
      : true;
  }

}
function normalizeAnchoredVwapSettings(drawing: Drawing, value: Record<string, unknown>) {
  if (drawing.tool === "anchoredVWAP") {
    const source = value.anchoredVwapSource;
    drawing.anchoredVwapSource = typeof source === "string" && REGRESSION_TREND_SOURCES.includes(
      source as (typeof REGRESSION_TREND_SOURCES)[number],
    ) ? source as Drawing["anchoredVwapSource"] : "hlc3";
    drawing.anchoredVwapCalculateBands = typeof value.anchoredVwapCalculateBands === "boolean"
      ? value.anchoredVwapCalculateBands
      : true;
    drawing.anchoredVwapBandMultiplier = finite(value.anchoredVwapBandMultiplier)
      ? Math.max(0, Math.min(100, value.anchoredVwapBandMultiplier))
      : 1;
    drawing.showPriceLabels = typeof value.showPriceLabels === "boolean"
      ? value.showPriceLabels
      : false;
  } else {
    delete drawing.anchoredVwapSource;
    delete drawing.anchoredVwapCalculateBands;
    delete drawing.anchoredVwapBandMultiplier;
  }

}
function normalizeBarsPatternSettings(drawing: Drawing, value: Record<string, unknown>) {
  if (drawing.tool === "barsPattern") {
    drawing.barsPatternMode = [0, 1, 2, 3, 4, 5, 6].includes(Number(value.barsPatternMode))
      ? Number(value.barsPatternMode) as NonNullable<Drawing["barsPatternMode"]>
      : 0;
    drawing.barsPatternMirrored = value.barsPatternMirrored === true;
    drawing.barsPatternFlipped = value.barsPatternFlipped === true;
    drawing.opacity = finite(value.opacity)
      ? Math.max(0, Math.min(1, value.opacity))
      : 1;
  } else {
    delete drawing.barsPatternMode;
    delete drawing.barsPatternMirrored;
    delete drawing.barsPatternFlipped;
  }

}
function normalizeGhostFeedSettings(drawing: Drawing, value: Record<string, unknown>) {
  if (drawing.tool === "ghostFeed") {
    drawing.ghostFeedAverageHL = finite(value.ghostFeedAverageHL)
      ? Math.max(0, Math.min(100_000, value.ghostFeedAverageHL))
      : 20;
    drawing.ghostFeedVariance = finite(value.ghostFeedVariance)
      ? Math.max(0, Math.min(100_000, value.ghostFeedVariance))
      : 50;
    const ghostColors = [
      ["ghostFeedUpColor", "#ACE5DC"],
      ["ghostFeedDownColor", "#FAA1A4"],
      ["ghostFeedBorderUpColor", "#089981"],
      ["ghostFeedBorderDownColor", "#F23645"],
      ["ghostFeedWickColor", "#808080"],
    ] as const;
    for (const [field, fallback] of ghostColors) {
      const color = value[field];
      drawing[field] = typeof color === "string" && color.length > 0 && color.length <= 64
        ? color
        : fallback;
    }
    drawing.ghostFeedDrawBorder = typeof value.ghostFeedDrawBorder === "boolean"
      ? value.ghostFeedDrawBorder
      : true;
    drawing.ghostFeedDrawWick = typeof value.ghostFeedDrawWick === "boolean"
      ? value.ghostFeedDrawWick
      : true;
    drawing.ghostFeedTransparency = finite(value.ghostFeedTransparency)
      ? Math.max(0, Math.min(100, value.ghostFeedTransparency))
      : 50;
  } else {
    delete drawing.ghostFeedAverageHL;
    delete drawing.ghostFeedVariance;
    delete drawing.ghostFeedUpColor;
    delete drawing.ghostFeedDownColor;
    delete drawing.ghostFeedBorderUpColor;
    delete drawing.ghostFeedBorderDownColor;
    delete drawing.ghostFeedWickColor;
    delete drawing.ghostFeedDrawBorder;
    delete drawing.ghostFeedDrawWick;
    delete drawing.ghostFeedTransparency;
  }

}
export function normalizeToolSettings(
  drawing: Drawing,
  value: Record<string, unknown>,
  metadata: ValidatedDrawingPayload["metadata"],
) {
  normalizeForecastSettings(drawing, value, metadata);
  normalizeRegressionSettings(drawing, value);
  normalizeAnchoredVwapSettings(drawing, value);
  normalizeBarsPatternSettings(drawing, value);
  normalizeGhostFeedSettings(drawing, value);
}
