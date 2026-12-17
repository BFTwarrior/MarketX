import type { Drawing, Point } from "@/types";
import { pointGeometrySignature } from "./pointGeometrySignature";

function positionForecastSignature(drawing: Drawing): string {
  return [
    drawing.forecastSourceTextColor,
    drawing.forecastSourceBackgroundColor,
    drawing.forecastSourceBorderColor,
    drawing.forecastTargetTextColor,
    drawing.forecastTargetBackgroundColor,
    drawing.forecastTargetBorderColor,
    drawing.forecastSuccessTextColor,
    drawing.forecastFailureTextColor,
    drawing.forecastSuccessBackgroundColor,
    drawing.forecastFailureBackgroundColor,
    drawing.forecastTransparency,
  ].join(",");
}

function anchoredVwapSignature(drawing: Drawing): string {
  return [
    drawing.anchoredVwapSource ?? "hlc3",
    drawing.anchoredVwapCalculateBands === false ? "0" : "1",
    drawing.anchoredVwapBandMultiplier ?? 1,
  ].join(",");
}

function ghostFeedSignature(drawing: Drawing): string {
  return [
    drawing.ghostFeedAverageHL ?? "20",
    drawing.ghostFeedVariance ?? "50",
    drawing.ghostFeedUpColor ?? "#ACE5DC",
    drawing.ghostFeedDownColor ?? "#FAA1A4",
    drawing.ghostFeedBorderUpColor ?? "#089981",
    drawing.ghostFeedBorderDownColor ?? "#F23645",
    drawing.ghostFeedWickColor ?? "#808080",
    drawing.ghostFeedDrawBorder === false ? "0" : "1",
    drawing.ghostFeedDrawWick === false ? "0" : "1",
    drawing.ghostFeedTransparency ?? "50",
  ].join(",");
}

function textAndShapeSignature(drawing: Drawing): string {
  return [
    drawing.extend ?? "",
    drawing.showMiddleLine ? "1" : "0",
    drawing.middleLineColor ?? "",
    drawing.middleLineStyle ?? "",
    drawing.bold ? "1" : "0",
    drawing.italic ? "1" : "0",
    drawing.textColor ?? "",
    drawing.textBackground ? "1" : "0",
    drawing.textBackgroundColor ?? "",
    drawing.textBorder ? "1" : "0",
    drawing.textBorderColor ?? "",
    drawing.textWrap ? "1" : "0",
    drawing.textHAlign ?? "",
    drawing.textVAlign ?? "",
  ].join(",");
}

function lineAndStatsSignature(drawing: Drawing): string {
  const core = [
    drawing.lineStart ?? "",
    drawing.lineEnd ?? "",
    drawing.showMidpoint === false ? "0" : "1",
    drawing.showPriceLabels == null ? "u" : drawing.showPriceLabels ? "1" : "0",
    drawing.showTimeLabel === false ? "0" : "1",
    drawing.showStats ? "1" : "0",
    JSON.stringify(drawing.lineStats ?? []),
    drawing.statsLabelTextColor ?? "",
    drawing.statsLabelOpacity ?? "",
    drawing.statsLabelFontSize ?? "",
    drawing.statsLabelBackground === false ? "0" : "1",
    drawing.statsLabelBackgroundColor ?? "",
    drawing.statsLabelBackgroundOpacity ?? "",
    drawing.lineStatsPosition ?? "",
    drawing.alwaysShowLineStats ? "1" : "0",
    drawing.channelBackground === false ? "0" : "1",
    JSON.stringify(drawing.channelLevels ?? []),
  ];
  return `${core.slice(0, 4).join(",")}${core[4]},${core.slice(5).join(",")}`;
}

function fibSignature(drawing: Drawing): string {
  return [
    drawing.fibTrendLine === false ? "0" : "1",
    drawing.fibTrendLineColor ?? "",
    drawing.fibTrendLineWidth ?? "",
    drawing.fibTrendLineStyle ?? "",
    drawing.fibLevelsLine === false ? "0" : "1",
    drawing.fibLevelLineColor ?? "",
    drawing.fibLevelLineWidth ?? "",
    drawing.fibLevelLineStyle ?? "",
    drawing.fibUseOneColor ? "1" : "0",
    drawing.fibBackground === false ? "0" : "1",
    drawing.fibReverse ? "1" : "0",
    drawing.fibShowPrices === false ? "0" : "1",
    drawing.fibShowLevels === false ? "0" : "1",
    drawing.fibLevelsFormat ?? "",
    drawing.fibLabelsHAlign ?? "",
    drawing.fibLabelsVAlign ?? "",
    drawing.fibShowText === false ? "0" : "1",
    drawing.fibTextHAlign ?? "",
    drawing.fibTextVAlign ?? "",
    drawing.fibLogScale ? "1" : "0",
    JSON.stringify(drawing.fibLevels ?? []),
  ].join(",");
}

function positionRiskSignature(drawing: Drawing): string {
  return [
    drawing.targetColor ?? "",
    drawing.stopColor ?? "",
    drawing.accountSize ?? "",
    drawing.accountCurrency ?? "",
    drawing.lotSize ?? "",
    drawing.riskValue ?? "",
    drawing.riskUnit ?? "",
    drawing.leverage ?? "",
    drawing.qtyPrecision ?? "",
    drawing.compactStats ? "1" : "0",
    drawing.alwaysShowStats === false ? "0" : "1",
    JSON.stringify(drawing.positionStats ?? []),
  ].join(",");
}

function dataToolSignature(drawing: Drawing): string {
  const regression = [
    drawing.regressionUpperDeviation,
    drawing.regressionLowerDeviation,
    drawing.regressionUseUpperDeviation,
    drawing.regressionUseLowerDeviation,
    drawing.regressionSource,
    drawing.regressionShowBaseLine,
    drawing.regressionShowUpperLine,
    drawing.regressionShowLowerLine,
    drawing.regressionExtendLines,
    drawing.regressionShowPearsonR,
  ].join(",");
  const volumeProfile = [
    drawing.volumeProfileRowsLayout,
    drawing.volumeProfileRows,
    drawing.volumeProfileValueAreaPercent,
    drawing.volumeProfileWidthPercent,
    drawing.volumeProfilePlacement,
    drawing.volumeProfileVolumeMode,
    drawing.volumeProfileShowHistogram,
    drawing.volumeProfileShowPointOfControl,
    drawing.volumeProfileShowValueAreaHigh,
    drawing.volumeProfileShowValueAreaLow,
  ].join(",");
  return `:reg=${regression}:vp=${volumeProfile}:gann=${JSON.stringify(drawing.gann ?? null)}`;
}

function drawingSignature(drawing: Drawing): string {
  let signature = `${drawing.id}:r=${drawing.clientRevision ?? 0}:z=${drawing.zIndex ?? 0}:${drawing.points.length}`;
  for (const point of drawing.points) {
    signature += `,${pointGeometrySignature(point)}`;
  }
  if (drawing.text != null) signature += `:text=${drawing.text}`;
  if (drawing.fontSize != null) signature += `:fs=${drawing.fontSize}`;
  if (drawing._textEditing) signature += ":text-editing";
  signature += `:st=${[
    drawing.color,
    drawing.lineWidth ?? "",
    drawing.lineStyle ?? "",
    drawing.fillColor ?? "",
    drawing.opacity ?? "",
    drawing.showLabels === false ? "0" : "1",
    drawing.visible === false ? "0" : "1",
  ].join(",")}`;
  signature += `:position-forecast=${positionForecastSignature(drawing)}`;
  signature += `:anchored-vwap=${anchoredVwapSignature(drawing)}`;
  signature += `:ghost-feed=${ghostFeedSignature(drawing)}`;
  signature += `:x=${textAndShapeSignature(drawing)}`;
  signature += `:parity=${lineAndStatsSignature(drawing)}`;
  signature += `:fib=${fibSignature(drawing)}`;
  signature += `:pos=${positionRiskSignature(drawing)}`;
  return signature + dataToolSignature(drawing);
}

export class DrawingSignatureCache {
  private lastDrawingsRef: Drawing[] | null = null;
  private lastDrawingsHash = "";

  get(drawings: Drawing[]): string {
    if (drawings === this.lastDrawingsRef) return this.lastDrawingsHash;
    this.lastDrawingsHash = String(drawings.length);
    for (const drawing of drawings) {
      this.lastDrawingsHash += `|${drawingSignature(drawing)}`;
    }
    this.lastDrawingsRef = drawings;
    return this.lastDrawingsHash;
  }
}

export function livePointsSignature(points: Map<string, Point[]> | null): string {
  if (!points || points.size === 0) return "-";
  let signature = String(points.size);
  for (const values of points.values()) {
    for (const point of values) {
      signature += `,${pointGeometrySignature(point)}`;
    }
  }
  return signature;
}

export function machineAnchorsSignature(
  anchors: readonly Point[] | undefined,
): string {
  if (!anchors?.length) return "-";
  return `${anchors.length}${anchors.map((anchor) => `,${pointGeometrySignature(anchor)}`).join("")}`;
}
