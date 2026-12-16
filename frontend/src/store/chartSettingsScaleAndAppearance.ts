import { isRecord } from "@/utils/isRecord";
import { DEFAULT_CHART_SETTINGS } from "./chartSettingsDefaults";
import {
  boolOr,
  colorOr,
  enumOr,
  numberOr,
  pairFrom,
  precisionOr,
  timeZoneOr,
} from "./chartSettingsValueSanitizers";
import type { ChartSettings } from "./chartSettingsTypes";

export function sanitizeScaleSettings(value: unknown): ChartSettings["scales"] {
  const scales = isRecord(value) ? value : {};
  const defaults = DEFAULT_CHART_SETTINGS.scales;
  return {
    mode: enumOr(scales.mode, defaults.mode, ["normal", "log", "percent", "base100"]),
    precision: precisionOr(scales.precision, defaults.precision),
    timeZone: timeZoneOr(scales.timeZone, defaults.timeZone),
    currencyVisibility: enumOr(scales.currencyVisibility, defaults.currencyVisibility, ["always", "hover", "never"]),
    autoLogButtonsVisibility: enumOr(scales.autoLogButtonsVisibility, defaults.autoLogButtonsVisibility, ["always", "hover", "never"]),
    lockPriceToBarRatio: boolOr(scales.lockPriceToBarRatio, defaults.lockPriceToBarRatio),
    lockedPriceToBarRatio: numberOr(scales.lockedPriceToBarRatio, defaults.lockedPriceToBarRatio, 0.01, 99999),
    scalePriceOnly: boolOr(scales.scalePriceOnly, defaults.scalePriceOnly),
    scaleInverted: boolOr(scales.scaleInverted, defaults.scaleInverted),
    axisBorderVisible: boolOr(scales.axisBorderVisible, defaults.axisBorderVisible),
    axisTicksVisible: boolOr(scales.axisTicksVisible, defaults.axisTicksVisible),
    axisPosition: enumOr(scales.axisPosition, defaults.axisPosition, ["auto", "left", "right"]),
    priceLabelsVisible: boolOr(scales.priceLabelsVisible, defaults.priceLabelsVisible),
    currentPriceMarkerVisible: boolOr(scales.currentPriceMarkerVisible, defaults.currentPriceMarkerVisible),
    currentPriceLineVisible: boolOr(scales.currentPriceLineVisible, defaults.currentPriceLineVisible),
    previousCloseLabelVisible: boolOr(scales.previousCloseLabelVisible, defaults.previousCloseLabelVisible),
    previousCloseLineVisible: boolOr(scales.previousCloseLineVisible, defaults.previousCloseLineVisible),
    highLowLineVisible: boolOr(scales.highLowLineVisible, defaults.highLowLineVisible),
    bidAskLineVisible: boolOr(scales.bidAskLineVisible, defaults.bidAskLineVisible),
    indicatorNamesVisible: boolOr(scales.indicatorNamesVisible, defaults.indicatorNamesVisible),
    indicatorValuesVisible: boolOr(scales.indicatorValuesVisible, defaults.indicatorValuesVisible),
    noOverlapLabels: boolOr(scales.noOverlapLabels, defaults.noOverlapLabels),
    plusButtonVisible: boolOr(scales.plusButtonVisible, defaults.plusButtonVisible),
    barCountdownVisible: boolOr(scales.barCountdownVisible, defaults.barCountdownVisible),
    symbolCodeMode: enumOr(scales.symbolCodeMode, defaults.symbolCodeMode, ["name", "value", "valueLine", "hidden"]),
    symbolCodeColors: pairFrom(scales.symbolCodeColors, defaults.symbolCodeColors),
    highLowMode: enumOr(scales.highLowMode, defaults.highLowMode, ["hidden", "value", "valueLine"]),
    highLowValueMode: enumOr(scales.highLowValueMode, defaults.highLowValueMode, ["pricePercent", "scale"]),
    highLowColors: pairFrom(scales.highLowColors, defaults.highLowColors),
    bidAskMode: enumOr(scales.bidAskMode, defaults.bidAskMode, ["hidden", "value", "valueLine"]),
    bidAskColors: pairFrom(scales.bidAskColors, defaults.bidAskColors),
    showWeekday: boolOr(scales.showWeekday, defaults.showWeekday),
    dateFormat: enumOr(scales.dateFormat, defaults.dateFormat, ["weekdayDate", "date", "iso"]),
    hoursFormat: enumOr(scales.hoursFormat, defaults.hoursFormat, ["12", "24"]),
    saveLeftChartEdge: boolOr(scales.saveLeftChartEdge, defaults.saveLeftChartEdge),
  };
}

export function sanitizeAppearanceSettings(value: unknown): ChartSettings["appearance"] {
  const appearance = isRecord(value) ? value : {};
  const defaults = DEFAULT_CHART_SETTINGS.appearance;
  return {
    backgroundStyle: enumOr(appearance.backgroundStyle, defaults.backgroundStyle, ["solid", "gradient"]),
    backgroundColor: colorOr(appearance.backgroundColor, defaults.backgroundColor),
    vertGridVisible: boolOr(appearance.vertGridVisible, defaults.vertGridVisible),
    vertGridColor: colorOr(appearance.vertGridColor, defaults.vertGridColor),
    vertGridStyle: enumOr(appearance.vertGridStyle, defaults.vertGridStyle, ["solid", "dashed", "dotted"]),
    horzGridVisible: boolOr(appearance.horzGridVisible, defaults.horzGridVisible),
    horzGridColor: colorOr(appearance.horzGridColor, defaults.horzGridColor),
    horzGridStyle: enumOr(appearance.horzGridStyle, defaults.horzGridStyle, ["solid", "dashed", "dotted"]),
    vertGridOpacity: numberOr(appearance.vertGridOpacity, defaults.vertGridOpacity, 0, 1),
    horzGridOpacity: numberOr(appearance.horzGridOpacity, defaults.horzGridOpacity, 0, 1),
    crosshairVisible: boolOr(appearance.crosshairVisible, defaults.crosshairVisible),
    crosshairColor: colorOr(appearance.crosshairColor, defaults.crosshairColor),
    crosshairOpacity: numberOr(appearance.crosshairOpacity, defaults.crosshairOpacity, 0, 1),
    crosshairWidth: numberOr(appearance.crosshairWidth, defaults.crosshairWidth, 1, 4),
    crosshairStyle: enumOr(appearance.crosshairStyle, defaults.crosshairStyle, ["solid", "dashed", "dotted"]),
    watermarkMode: enumOr(appearance.watermarkMode, defaults.watermarkMode, ["replay", "always", "hidden"]),
    watermarkColor: colorOr(appearance.watermarkColor, defaults.watermarkColor),
    watermarkOpacity: numberOr(appearance.watermarkOpacity, defaults.watermarkOpacity, 0, 1),
    textColor: colorOr(appearance.textColor, defaults.textColor),
    textSize: numberOr(appearance.textSize, defaults.textSize, 8, 32),
    lineColor: colorOr(appearance.lineColor, defaults.lineColor),
    lineOpacity: numberOr(appearance.lineOpacity, defaults.lineOpacity, 0, 1),
    paneSeparatorVisible: boolOr(appearance.paneSeparatorVisible, defaults.paneSeparatorVisible),
    paneSeparatorColor: colorOr(appearance.paneSeparatorColor, defaults.paneSeparatorColor),
    paneSeparatorOpacity: numberOr(appearance.paneSeparatorOpacity, defaults.paneSeparatorOpacity, 0, 1),
    navigationVisibility: enumOr(appearance.navigationVisibility, defaults.navigationVisibility, ["always", "hover", "never"]),
    windowVisibility: enumOr(appearance.windowVisibility, defaults.windowVisibility, ["always", "hover", "never"]),
    marginTop: numberOr(appearance.marginTop, defaults.marginTop, 0, 50),
    marginBottom: numberOr(appearance.marginBottom, defaults.marginBottom, 0, 50),
    marginRight: numberOr(appearance.marginRight, defaults.marginRight, 0, 50),
    marginLeft: numberOr(appearance.marginLeft, defaults.marginLeft, 0, 50),
  };
}
