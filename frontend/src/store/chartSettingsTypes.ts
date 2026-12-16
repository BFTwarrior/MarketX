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
