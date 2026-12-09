import { isRecord } from "@/utils/isRecord";

export const CHART_SETTINGS_TAB_IDS = [
  "symbol",
  "status",
  "scales",
  "appearance",
  "trading",
  "alerts",
  "events",
] as const;

export type ChartSettingsTab = (typeof CHART_SETTINGS_TAB_IDS)[number];

export function sanitizeChartSettingsTab(value: unknown): ChartSettingsTab {
  return typeof value === "string" &&
      (CHART_SETTINGS_TAB_IDS as readonly string[]).includes(value)
    ? value as ChartSettingsTab
    : "symbol";
}
export type ChartScaleMode = "normal" | "log" | "percent" | "base100";
export type ChartVisibility = "always" | "hover" | "never";
export type ChartTitleMode = "name" | "symbol" | "full";
export type ChartHoursFormat = "12" | "24";
export type ChartBackgroundStyle = "solid" | "gradient";
export type ChartValueUnit = "money" | "ticks" | "percent";
export type ChartLineStyle = "solid" | "dashed" | "dotted";
export type ChartAlignment = "left" | "center" | "right";
export type ChartPrecision =
  | "default"
  | number
  | "1/2"
  | "1/4"
  | "1/8"
  | "1/16"
  | "1/32"
  | "1/64"
  | "1/128"
  | "1/320";
export type ChartLabelMode = "hidden" | "value" | "valueLine";
/**
 * TradingView's "Chart style" list, measured from TV Desktop 3.5.0 (21 items in
 * menu order — see the A1 evidence in the 2026-11-15-tv-parity iteration).
 *
 * `hollowCandles` keeps the candlestick series and drops the body fill (border
 * + wick remain), `heikinAshi` and the line family are drawn by an overlay
 * series — see `useChartChartStyle`. Styles the engine cannot render yet stay
 * in the persisted union so the menu can list them (grayed out), while the
 * renderer falls back to the plain candlestick; the menu never lets a grayed
 * style become the persisted value.
 */
export const CHART_CHART_STYLES = [
  "bars",
  "candles",
  "hollowCandles",
  "volumeCandles",
  "line",
  "lineWithMarkers",
  "stepLine",
  "area",
  "hlcArea",
  "baseline",
  "columns",
  "highLow",
  "volumeFootprint",
  "timePriceOpportunity",
  "sessionVolumeProfile",
  "heikinAshi",
  "renko",
  "lineBreak",
  "kagi",
  "pointAndFigure",
  "range",
] as const;
export type ChartChartStyle = (typeof CHART_CHART_STYLES)[number];

export interface ColorPair {
  up: string;
  down: string;
}

export interface ChartSettings {
  symbol: {
    style: ChartChartStyle;
    colorByPreviousClose: boolean;
    bodyVisible: boolean;
    body: ColorPair;
    borderVisible: boolean;
    border: ColorPair;
    wickVisible: boolean;
    wick: ColorPair;
    upColor: string;
    downColor: string;
    sessionMode: "regular" | "extended" | "all";
    contractAdjustment: boolean;
    dividendAdjustment: boolean;
  };
  status: {
    logoVisible: boolean;
    titleVisible: boolean;
    titleMode: ChartTitleMode;
    valuesVisible: boolean;
    changeValuesVisible: boolean;
    volumeVisible: boolean;
    lastDayChangeVisible: boolean;
    buySellButtonsVisible: boolean;
    backgroundVisible: boolean;
    backgroundOpacity: number;
  };
  scales: {
    mode: ChartScaleMode;
    precision: ChartPrecision;
    timeZone: string;
    currencyVisibility: ChartVisibility;
    /** Visibility of TradingView's A/L coordinate mode buttons. */
    autoLogButtonsVisibility: ChartVisibility;
    lockPriceToBarRatio: boolean;
    lockedPriceToBarRatio: number;
    scalePriceOnly: boolean;
    scaleInverted: boolean;
    axisBorderVisible: boolean;
    axisTicksVisible: boolean;
    axisPosition: "auto" | "left" | "right";
    priceLabelsVisible: boolean;
    currentPriceMarkerVisible: boolean;
    currentPriceLineVisible: boolean;
    previousCloseLabelVisible: boolean;
    previousCloseLineVisible: boolean;
    highLowLineVisible: boolean;
    bidAskLineVisible: boolean;
    indicatorNamesVisible: boolean;
    indicatorValuesVisible: boolean;
    noOverlapLabels: boolean;
    plusButtonVisible: boolean;
    barCountdownVisible: boolean;
    symbolCodeMode: "name" | ChartLabelMode;
    symbolCodeColors: ColorPair;
    highLowMode: ChartLabelMode;
    highLowValueMode: "pricePercent" | "scale";
    highLowColors: ColorPair;
    bidAskMode: ChartLabelMode;
    bidAskColors: ColorPair;
    showWeekday: boolean;
    dateFormat: "weekdayDate" | "date" | "iso";
    hoursFormat: ChartHoursFormat;
    saveLeftChartEdge: boolean;
  };
  appearance: {
    backgroundStyle: ChartBackgroundStyle;
    backgroundColor: string;
    vertGridVisible: boolean;
    vertGridColor: string;
    vertGridStyle: ChartLineStyle;
    horzGridVisible: boolean;
    horzGridColor: string;
    horzGridStyle: ChartLineStyle;
    crosshairVisible: boolean;
    crosshairColor: string;
    crosshairOpacity: number;
    crosshairWidth: number;
    crosshairStyle: ChartLineStyle;
    watermarkMode: "replay" | "always" | "hidden";
    watermarkColor: string;
    watermarkOpacity: number;
    textColor: string;
    textSize: number;
    lineColor: string;
    lineOpacity: number;
    paneSeparatorVisible: boolean;
    paneSeparatorColor: string;
    paneSeparatorOpacity: number;
    vertGridOpacity: number;
    horzGridOpacity: number;
    navigationVisibility: ChartVisibility;
    windowVisibility: ChartVisibility;
    marginTop: number;
    marginBottom: number;
    marginRight: number;
    marginLeft: number;
  };
  trading: {
    buySellButtonsVisible: boolean;
    instantTrading: boolean;
    executionSound: boolean;
    executionSoundVolume: number;
    sound: "bell" | "pop" | "none";
    onlyRejectedNotifications: boolean;
    positionsOrdersVisible: boolean;
    reversePositionButtonVisible: boolean;
    marketOrderPreviewVisible: boolean;
    profitLossVisible: boolean;
    profitLossUnit: ChartValueUnit;
    holdingsVisible: boolean;
    bracketsVisible: boolean;
    bracketsUnit: ChartValueUnit;
    ordersVisible: boolean;
    positionsVisible: boolean;
    ordersPositionAlignment: ChartAlignment;
    extendedPriceLineVisible: boolean;
    executionMarkersVisible: boolean;
    executionLabelsVisible: boolean;
    chartSnapshotTradingVisible: boolean;
    /** Legacy split fields retained for migration from earlier candidates. */
    ordersOnScreenshotsVisible: boolean;
    executionsOnScreenshotsVisible: boolean;
    positionsOnScreenshotsVisible: boolean;
  };
  alerts: {
    alertLineVisible: boolean;
    alertLineColor: string;
    onlyActiveAlerts: boolean;
    alertVolumeEnabled: boolean;
    alertVolume: number;
    autoHideToasts: boolean;
  };
  events: {
    ideasVisible: boolean;
    ideasFilter: "all";
    economicEventsVisible: boolean;
    futureEventsOnly: boolean;
    eventLineVisible: boolean;
    eventLineColor: string;
    newsVisible: boolean;
    newsNotificationsVisible: boolean;
    /** Conditional fields retained for instruments that expose extra event types. */
    dividendsVisible: boolean;
    splitsVisible: boolean;
    earningsVisible: boolean;
    earningsBreakVisible: boolean;
  };
}

const DEFAULT_BULL = "#089981";
const DEFAULT_BEAR = "#f23645";
const DEFAULT_GRID = "#202938";
const DEFAULT_TEXT = "#b8c3d4";

export const DEFAULT_CHART_SETTINGS: ChartSettings = {
  symbol: {
    style: "candles",
    colorByPreviousClose: false,
    bodyVisible: true,
    body: { up: DEFAULT_BULL, down: DEFAULT_BEAR },
    borderVisible: true,
    border: { up: DEFAULT_BULL, down: DEFAULT_BEAR },
    wickVisible: true,
    wick: { up: DEFAULT_BULL, down: DEFAULT_BEAR },
    upColor: DEFAULT_BULL,
    downColor: DEFAULT_BEAR,
    sessionMode: "regular",
    contractAdjustment: false,
    dividendAdjustment: false,
  },
  status: {
    logoVisible: true,
    titleVisible: true,
    titleMode: "name",
    valuesVisible: true,
    changeValuesVisible: true,
    volumeVisible: false,
    lastDayChangeVisible: false,
    buySellButtonsVisible: true,
    backgroundVisible: true,
    backgroundOpacity: 0.5,
  },
  scales: {
    mode: "normal",
    precision: "default",
    timeZone: "Asia/Shanghai",
    currencyVisibility: "hover",
    autoLogButtonsVisibility: "hover",
    lockPriceToBarRatio: false,
    lockedPriceToBarRatio: 6.5888,
    scalePriceOnly: false,
    scaleInverted: false,
    // TradingView draws no vertical line between the plot and the price axis;
    // the axis reads as part of the chart. See chartVisualProfile's
    // `mainPriceScaleOptions`.
    axisBorderVisible: false,
    axisTicksVisible: true,
    axisPosition: "auto",
    priceLabelsVisible: true,
    currentPriceMarkerVisible: true,
    currentPriceLineVisible: true,
    previousCloseLabelVisible: false,
    previousCloseLineVisible: false,
    highLowLineVisible: false,
    bidAskLineVisible: false,
    indicatorNamesVisible: false,
    indicatorValuesVisible: true,
    noOverlapLabels: true,
    plusButtonVisible: true,
    barCountdownVisible: true,
    symbolCodeMode: "hidden",
    symbolCodeColors: { up: "#26a69a", down: "#ef5350" },
    highLowMode: "hidden",
    highLowValueMode: "scale",
    highLowColors: { up: "#26a69a", down: "#ef5350" },
    bidAskMode: "hidden",
    bidAskColors: { up: "#2962ff", down: "#f48fb1" },
    showWeekday: true,
    dateFormat: "weekdayDate",
    hoursFormat: "24",
    saveLeftChartEdge: false,
  },
  appearance: {
    backgroundStyle: "solid",
    backgroundColor: "#0b1220",
    vertGridVisible: true,
    vertGridColor: DEFAULT_GRID,
    vertGridStyle: "dotted",
    horzGridVisible: true,
    horzGridColor: DEFAULT_GRID,
    horzGridStyle: "dotted",
    vertGridOpacity: 1,
    horzGridOpacity: 1,
    crosshairVisible: true,
    crosshairColor: "#7f8aa3",
    crosshairOpacity: 1,
    crosshairWidth: 1,
    crosshairStyle: "dashed",
    watermarkMode: "replay",
    watermarkColor: "#7f8aa3",
    watermarkOpacity: 0.5,
    textColor: DEFAULT_TEXT,
    textSize: 12,
    lineColor: DEFAULT_GRID,
    lineOpacity: 1,
    paneSeparatorVisible: true,
    paneSeparatorColor: DEFAULT_GRID,
    paneSeparatorOpacity: 1,
    navigationVisibility: "hover",
    windowVisibility: "hover",
    marginTop: 10,
    marginBottom: 8,
    marginRight: 10,
    marginLeft: 10,
  },
  trading: {
    buySellButtonsVisible: true,
    instantTrading: false,
    executionSound: false,
    executionSoundVolume: 0.5,
    sound: "bell",
    onlyRejectedNotifications: false,
    positionsOrdersVisible: true,
    reversePositionButtonVisible: true,
    marketOrderPreviewVisible: true,
    profitLossVisible: true,
    profitLossUnit: "money",
    holdingsVisible: true,
    bracketsVisible: true,
    bracketsUnit: "money",
    ordersVisible: true,
    positionsVisible: true,
    ordersPositionAlignment: "right",
    extendedPriceLineVisible: false,
    executionMarkersVisible: true,
    executionLabelsVisible: false,
    chartSnapshotTradingVisible: false,
    ordersOnScreenshotsVisible: true,
    executionsOnScreenshotsVisible: true,
    positionsOnScreenshotsVisible: true,
  },
  alerts: {
    alertLineVisible: true,
    alertLineColor: "#2962ff",
    onlyActiveAlerts: false,
    alertVolumeEnabled: true,
    alertVolume: 0.5,
    autoHideToasts: false,
  },
  events: {
    ideasVisible: false,
    ideasFilter: "all",
    economicEventsVisible: true,
    futureEventsOnly: true,
    eventLineVisible: false,
    eventLineColor: "#555555",
    newsVisible: true,
    newsNotificationsVisible: false,
    dividendsVisible: true,
    splitsVisible: true,
    earningsVisible: true,
    earningsBreakVisible: true,
  },
};

const HEX_COLOR = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
const RGB_COLOR = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*((?:\d+(?:\.\d*)?|\.\d+))\s*)?\)$/i;

function colorOr(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (HEX_COLOR.test(trimmed)) return trimmed;

  const rgb = RGB_COLOR.exec(trimmed);
  if (!rgb) return fallback;
  const channels = rgb.slice(1, 4).map(Number);
  const alpha = rgb[4] === undefined ? 1 : Number(rgb[4]);
  if (
    channels.some((channel) => !Number.isFinite(channel)) ||
    !Number.isFinite(alpha) ||
    alpha < 0 ||
    alpha > 1
  ) {
    return fallback;
  }
  return trimmed;
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function numberOr(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function enumOr<T extends string>(value: unknown, fallback: T, values: readonly T[]): T {
  return typeof value === "string" && values.includes(value as T) ? (value as T) : fallback;
}

const FRACTION_PRECISIONS = ["1/2", "1/4", "1/8", "1/16", "1/32", "1/64", "1/128", "1/320"] as const;

function precisionOr(value: unknown, fallback: ChartPrecision): ChartPrecision {
  if (value === "default" || (typeof value === "string" && FRACTION_PRECISIONS.includes(value as (typeof FRACTION_PRECISIONS)[number]))) {
    return value as ChartPrecision;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.min(15, value));
  }
  return fallback;
}

function timeZoneOr(value: unknown, fallback: string): string {
  if (typeof value !== "string" || !value.trim()) return fallback;
  const timeZone = value.trim();
  if (timeZone === "exchange") return timeZone;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return timeZone;
  } catch {
    return fallback;
  }
}

function pairFrom(value: unknown, fallback: ColorPair): ColorPair {
  const pair = isRecord(value) ? value : {};
  return {
    up: colorOr(pair.up, fallback.up),
    down: colorOr(pair.down, fallback.down),
  };
}

export function sanitizeChartSettings(value: unknown): ChartSettings {
  const stored = isRecord(value) ? value : {};
  const symbol = isRecord(stored.symbol) ? stored.symbol : {};
  const legacyUp = colorOr(symbol.upColor, DEFAULT_BULL);
  const legacyDown = colorOr(symbol.downColor, DEFAULT_BEAR);
  const defaults = DEFAULT_CHART_SETTINGS;
  const body = pairFrom(symbol.body, { up: legacyUp, down: legacyDown });
  const border = pairFrom(symbol.border, body);
  const wick = pairFrom(symbol.wick, body);
  const status = isRecord(stored.status) ? stored.status : {};
  const scales = isRecord(stored.scales) ? stored.scales : {};
  const appearance = isRecord(stored.appearance) ? stored.appearance : {};
  const trading = isRecord(stored.trading) ? stored.trading : {};
  const alerts = isRecord(stored.alerts) ? stored.alerts : {};
  const events = isRecord(stored.events) ? stored.events : {};

  return {
    symbol: {
      style: enumOr(symbol.style, defaults.symbol.style, CHART_CHART_STYLES),
      colorByPreviousClose: boolOr(symbol.colorByPreviousClose, defaults.symbol.colorByPreviousClose),
      bodyVisible: boolOr(symbol.bodyVisible, defaults.symbol.bodyVisible),
      body,
      borderVisible: boolOr(symbol.borderVisible, defaults.symbol.borderVisible),
      border,
      wickVisible: boolOr(symbol.wickVisible, defaults.symbol.wickVisible),
      wick,
      upColor: body.up,
      downColor: body.down,
      sessionMode: enumOr(symbol.sessionMode, defaults.symbol.sessionMode, ["regular", "extended", "all"]),
      contractAdjustment: boolOr(symbol.contractAdjustment, defaults.symbol.contractAdjustment),
      dividendAdjustment: boolOr(symbol.dividendAdjustment, defaults.symbol.dividendAdjustment),
    },
    status: {
      logoVisible: boolOr(status.logoVisible, defaults.status.logoVisible),
      titleVisible: boolOr(status.titleVisible, defaults.status.titleVisible),
      titleMode: enumOr(status.titleMode, defaults.status.titleMode, ["name", "symbol", "full"]),
      valuesVisible: boolOr(status.valuesVisible, defaults.status.valuesVisible),
      changeValuesVisible: boolOr(status.changeValuesVisible, defaults.status.changeValuesVisible),
      volumeVisible: boolOr(status.volumeVisible, defaults.status.volumeVisible),
      lastDayChangeVisible: boolOr(status.lastDayChangeVisible, defaults.status.lastDayChangeVisible),
      buySellButtonsVisible: boolOr(status.buySellButtonsVisible, defaults.status.buySellButtonsVisible),
      backgroundVisible: boolOr(status.backgroundVisible, defaults.status.backgroundVisible),
      backgroundOpacity: numberOr(status.backgroundOpacity, defaults.status.backgroundOpacity, 0, 1),
    },
    scales: {
      mode: enumOr(scales.mode, defaults.scales.mode, ["normal", "log", "percent", "base100"]),
      precision: precisionOr(scales.precision, defaults.scales.precision),
      timeZone: timeZoneOr(scales.timeZone, defaults.scales.timeZone),
      currencyVisibility: enumOr(scales.currencyVisibility, defaults.scales.currencyVisibility, ["always", "hover", "never"]),
      autoLogButtonsVisibility: enumOr(scales.autoLogButtonsVisibility, defaults.scales.autoLogButtonsVisibility, ["always", "hover", "never"]),
      lockPriceToBarRatio: boolOr(scales.lockPriceToBarRatio, defaults.scales.lockPriceToBarRatio),
      lockedPriceToBarRatio: numberOr(scales.lockedPriceToBarRatio, defaults.scales.lockedPriceToBarRatio, 0.01, 99999),
      scalePriceOnly: boolOr(scales.scalePriceOnly, defaults.scales.scalePriceOnly),
      scaleInverted: boolOr(scales.scaleInverted, defaults.scales.scaleInverted),
      axisBorderVisible: boolOr(scales.axisBorderVisible, defaults.scales.axisBorderVisible),
      axisTicksVisible: boolOr(scales.axisTicksVisible, defaults.scales.axisTicksVisible),
      axisPosition: enumOr(scales.axisPosition, defaults.scales.axisPosition, ["auto", "left", "right"]),
      priceLabelsVisible: boolOr(scales.priceLabelsVisible, defaults.scales.priceLabelsVisible),
      currentPriceMarkerVisible: boolOr(scales.currentPriceMarkerVisible, defaults.scales.currentPriceMarkerVisible),
      currentPriceLineVisible: boolOr(scales.currentPriceLineVisible, defaults.scales.currentPriceLineVisible),
      previousCloseLabelVisible: boolOr(scales.previousCloseLabelVisible, defaults.scales.previousCloseLabelVisible),
      previousCloseLineVisible: boolOr(scales.previousCloseLineVisible, defaults.scales.previousCloseLineVisible),
      highLowLineVisible: boolOr(scales.highLowLineVisible, defaults.scales.highLowLineVisible),
      bidAskLineVisible: boolOr(scales.bidAskLineVisible, defaults.scales.bidAskLineVisible),
      indicatorNamesVisible: boolOr(scales.indicatorNamesVisible, defaults.scales.indicatorNamesVisible),
      indicatorValuesVisible: boolOr(scales.indicatorValuesVisible, defaults.scales.indicatorValuesVisible),
      noOverlapLabels: boolOr(scales.noOverlapLabels, defaults.scales.noOverlapLabels),
      plusButtonVisible: boolOr(scales.plusButtonVisible, defaults.scales.plusButtonVisible),
      barCountdownVisible: boolOr(scales.barCountdownVisible, defaults.scales.barCountdownVisible),
      symbolCodeMode: enumOr(scales.symbolCodeMode, defaults.scales.symbolCodeMode, ["name", "value", "valueLine", "hidden"]),
      symbolCodeColors: pairFrom(scales.symbolCodeColors, defaults.scales.symbolCodeColors),
      highLowMode: enumOr(scales.highLowMode, defaults.scales.highLowMode, ["hidden", "value", "valueLine"]),
      highLowValueMode: enumOr(scales.highLowValueMode, defaults.scales.highLowValueMode, ["pricePercent", "scale"]),
      highLowColors: pairFrom(scales.highLowColors, defaults.scales.highLowColors),
      bidAskMode: enumOr(scales.bidAskMode, defaults.scales.bidAskMode, ["hidden", "value", "valueLine"]),
      bidAskColors: pairFrom(scales.bidAskColors, defaults.scales.bidAskColors),
      showWeekday: boolOr(scales.showWeekday, defaults.scales.showWeekday),
      dateFormat: enumOr(scales.dateFormat, defaults.scales.dateFormat, ["weekdayDate", "date", "iso"]),
      hoursFormat: enumOr(scales.hoursFormat, defaults.scales.hoursFormat, ["12", "24"]),
      saveLeftChartEdge: boolOr(scales.saveLeftChartEdge, defaults.scales.saveLeftChartEdge),
    },
    appearance: {
      backgroundStyle: enumOr(appearance.backgroundStyle, defaults.appearance.backgroundStyle, ["solid", "gradient"]),
      backgroundColor: colorOr(appearance.backgroundColor, defaults.appearance.backgroundColor),
      vertGridVisible: boolOr(appearance.vertGridVisible, defaults.appearance.vertGridVisible),
      vertGridColor: colorOr(appearance.vertGridColor, defaults.appearance.vertGridColor),
      vertGridStyle: enumOr(appearance.vertGridStyle, defaults.appearance.vertGridStyle, ["solid", "dashed", "dotted"]),
      horzGridVisible: boolOr(appearance.horzGridVisible, defaults.appearance.horzGridVisible),
      horzGridColor: colorOr(appearance.horzGridColor, defaults.appearance.horzGridColor),
      horzGridStyle: enumOr(appearance.horzGridStyle, defaults.appearance.horzGridStyle, ["solid", "dashed", "dotted"]),
      vertGridOpacity: numberOr(appearance.vertGridOpacity, defaults.appearance.vertGridOpacity, 0, 1),
      horzGridOpacity: numberOr(appearance.horzGridOpacity, defaults.appearance.horzGridOpacity, 0, 1),
      crosshairVisible: boolOr(appearance.crosshairVisible, defaults.appearance.crosshairVisible),
      crosshairColor: colorOr(appearance.crosshairColor, defaults.appearance.crosshairColor),
      crosshairOpacity: numberOr(appearance.crosshairOpacity, defaults.appearance.crosshairOpacity, 0, 1),
      crosshairWidth: numberOr(appearance.crosshairWidth, defaults.appearance.crosshairWidth, 1, 4),
      crosshairStyle: enumOr(appearance.crosshairStyle, defaults.appearance.crosshairStyle, ["solid", "dashed", "dotted"]),
      watermarkMode: enumOr(appearance.watermarkMode, defaults.appearance.watermarkMode, ["replay", "always", "hidden"]),
      watermarkColor: colorOr(appearance.watermarkColor, defaults.appearance.watermarkColor),
      watermarkOpacity: numberOr(appearance.watermarkOpacity, defaults.appearance.watermarkOpacity, 0, 1),
      textColor: colorOr(appearance.textColor, defaults.appearance.textColor),
      textSize: numberOr(appearance.textSize, defaults.appearance.textSize, 8, 32),
      lineColor: colorOr(appearance.lineColor, defaults.appearance.lineColor),
      lineOpacity: numberOr(appearance.lineOpacity, defaults.appearance.lineOpacity, 0, 1),
      paneSeparatorVisible: boolOr(appearance.paneSeparatorVisible, defaults.appearance.paneSeparatorVisible),
      paneSeparatorColor: colorOr(appearance.paneSeparatorColor, defaults.appearance.paneSeparatorColor),
      paneSeparatorOpacity: numberOr(appearance.paneSeparatorOpacity, defaults.appearance.paneSeparatorOpacity, 0, 1),
      navigationVisibility: enumOr(appearance.navigationVisibility, defaults.appearance.navigationVisibility, ["always", "hover", "never"]),
      windowVisibility: enumOr(appearance.windowVisibility, defaults.appearance.windowVisibility, ["always", "hover", "never"]),
      marginTop: numberOr(appearance.marginTop, defaults.appearance.marginTop, 0, 50),
      marginBottom: numberOr(appearance.marginBottom, defaults.appearance.marginBottom, 0, 50),
      marginRight: numberOr(appearance.marginRight, defaults.appearance.marginRight, 0, 50),
      marginLeft: numberOr(appearance.marginLeft, defaults.appearance.marginLeft, 0, 50),
    },
    trading: {
      buySellButtonsVisible: boolOr(trading.buySellButtonsVisible, defaults.trading.buySellButtonsVisible),
      instantTrading: boolOr(trading.instantTrading, defaults.trading.instantTrading),
      executionSound: boolOr(trading.executionSound, defaults.trading.executionSound),
      executionSoundVolume: numberOr(trading.executionSoundVolume, defaults.trading.executionSoundVolume, 0, 1),
      sound: enumOr(trading.sound, defaults.trading.sound, ["bell", "pop", "none"]),
      onlyRejectedNotifications: boolOr(trading.onlyRejectedNotifications, defaults.trading.onlyRejectedNotifications),
      positionsOrdersVisible: boolOr(trading.positionsOrdersVisible, defaults.trading.positionsOrdersVisible),
      reversePositionButtonVisible: boolOr(trading.reversePositionButtonVisible, defaults.trading.reversePositionButtonVisible),
      marketOrderPreviewVisible: boolOr(trading.marketOrderPreviewVisible, defaults.trading.marketOrderPreviewVisible),
      profitLossVisible: boolOr(trading.profitLossVisible, defaults.trading.profitLossVisible),
      profitLossUnit: enumOr(trading.profitLossUnit, defaults.trading.profitLossUnit, ["money", "ticks", "percent"]),
      holdingsVisible: boolOr(trading.holdingsVisible, defaults.trading.holdingsVisible),
      bracketsVisible: boolOr(trading.bracketsVisible, defaults.trading.bracketsVisible),
      bracketsUnit: enumOr(trading.bracketsUnit, defaults.trading.bracketsUnit, ["money", "ticks", "percent"]),
      ordersVisible: boolOr(trading.ordersVisible, defaults.trading.ordersVisible),
      positionsVisible: boolOr(trading.positionsVisible, defaults.trading.positionsVisible),
      ordersPositionAlignment: enumOr(trading.ordersPositionAlignment, defaults.trading.ordersPositionAlignment, ["left", "center", "right"]),
      extendedPriceLineVisible: boolOr(trading.extendedPriceLineVisible, defaults.trading.extendedPriceLineVisible),
      executionMarkersVisible: boolOr(trading.executionMarkersVisible, defaults.trading.executionMarkersVisible),
      executionLabelsVisible: boolOr(trading.executionLabelsVisible, defaults.trading.executionLabelsVisible),
      chartSnapshotTradingVisible: boolOr(
        trading.chartSnapshotTradingVisible,
        boolOr(trading.ordersOnScreenshotsVisible, defaults.trading.ordersOnScreenshotsVisible)
          && boolOr(trading.executionsOnScreenshotsVisible, defaults.trading.executionsOnScreenshotsVisible)
          && boolOr(trading.positionsOnScreenshotsVisible, defaults.trading.positionsOnScreenshotsVisible),
      ),
      ordersOnScreenshotsVisible: boolOr(trading.ordersOnScreenshotsVisible, defaults.trading.ordersOnScreenshotsVisible),
      executionsOnScreenshotsVisible: boolOr(trading.executionsOnScreenshotsVisible, defaults.trading.executionsOnScreenshotsVisible),
      positionsOnScreenshotsVisible: boolOr(trading.positionsOnScreenshotsVisible, defaults.trading.positionsOnScreenshotsVisible),
    },
    alerts: {
      alertLineVisible: boolOr(alerts.alertLineVisible, defaults.alerts.alertLineVisible),
      alertLineColor: colorOr(alerts.alertLineColor, defaults.alerts.alertLineColor),
      onlyActiveAlerts: boolOr(alerts.onlyActiveAlerts, defaults.alerts.onlyActiveAlerts),
      alertVolumeEnabled: boolOr(alerts.alertVolumeEnabled, defaults.alerts.alertVolumeEnabled),
      alertVolume: numberOr(alerts.alertVolume, defaults.alerts.alertVolume, 0, 1),
      autoHideToasts: boolOr(alerts.autoHideToasts, defaults.alerts.autoHideToasts),
    },
    events: {
      ideasVisible: boolOr(events.ideasVisible, defaults.events.ideasVisible),
      ideasFilter: enumOr(events.ideasFilter, defaults.events.ideasFilter, ["all"]),
      economicEventsVisible: boolOr(events.economicEventsVisible, defaults.events.economicEventsVisible),
      futureEventsOnly: boolOr(events.futureEventsOnly, defaults.events.futureEventsOnly),
      eventLineVisible: boolOr(events.eventLineVisible, defaults.events.eventLineVisible),
      eventLineColor: colorOr(events.eventLineColor, defaults.events.eventLineColor),
      newsVisible: boolOr(events.newsVisible, defaults.events.newsVisible),
      newsNotificationsVisible: boolOr(events.newsNotificationsVisible, defaults.events.newsNotificationsVisible),
      dividendsVisible: boolOr(events.dividendsVisible, defaults.events.dividendsVisible),
      splitsVisible: boolOr(events.splitsVisible, defaults.events.splitsVisible),
      earningsVisible: boolOr(events.earningsVisible, defaults.events.earningsVisible),
      earningsBreakVisible: boolOr(events.earningsBreakVisible, defaults.events.earningsBreakVisible),
    },
  };
}

/** One-time compatibility migration for the TradingView-like default line styles. */
export function migrateGridCrosshairStyles(value: unknown): ChartSettings {
  const settings = sanitizeChartSettings(value);
  return {
    ...settings,
    appearance: {
      ...settings.appearance,
      vertGridStyle: "dotted",
      horzGridStyle: "dotted",
      crosshairStyle: "dashed",
    },
  };
}

/** One-time chart-only preference migration to the current TV-style defaults. */
export function migrateChartSettingsToTradingViewDefaults(): ChartSettings {
  return sanitizeChartSettings(DEFAULT_CHART_SETTINGS);
}
