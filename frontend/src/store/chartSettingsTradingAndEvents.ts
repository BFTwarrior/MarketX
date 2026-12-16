import { isRecord } from "@/utils/isRecord";
import { DEFAULT_CHART_SETTINGS } from "./chartSettingsDefaults";
import {
  boolOr,
  colorOr,
  enumOr,
  numberOr,
} from "./chartSettingsValueSanitizers";
import type { ChartSettings } from "./chartSettingsTypes";

export function sanitizeTradingSettings(value: unknown): ChartSettings["trading"] {
  const trading = isRecord(value) ? value : {};
  const defaults = DEFAULT_CHART_SETTINGS.trading;
  return {
    buySellButtonsVisible: boolOr(trading.buySellButtonsVisible, defaults.buySellButtonsVisible),
    instantTrading: boolOr(trading.instantTrading, defaults.instantTrading),
    executionSound: boolOr(trading.executionSound, defaults.executionSound),
    executionSoundVolume: numberOr(trading.executionSoundVolume, defaults.executionSoundVolume, 0, 1),
    sound: enumOr(trading.sound, defaults.sound, ["bell", "pop", "none"]),
    onlyRejectedNotifications: boolOr(trading.onlyRejectedNotifications, defaults.onlyRejectedNotifications),
    positionsOrdersVisible: boolOr(trading.positionsOrdersVisible, defaults.positionsOrdersVisible),
    reversePositionButtonVisible: boolOr(trading.reversePositionButtonVisible, defaults.reversePositionButtonVisible),
    marketOrderPreviewVisible: boolOr(trading.marketOrderPreviewVisible, defaults.marketOrderPreviewVisible),
    profitLossVisible: boolOr(trading.profitLossVisible, defaults.profitLossVisible),
    profitLossUnit: enumOr(trading.profitLossUnit, defaults.profitLossUnit, ["money", "ticks", "percent"]),
    holdingsVisible: boolOr(trading.holdingsVisible, defaults.holdingsVisible),
    bracketsVisible: boolOr(trading.bracketsVisible, defaults.bracketsVisible),
    bracketsUnit: enumOr(trading.bracketsUnit, defaults.bracketsUnit, ["money", "ticks", "percent"]),
    ordersVisible: boolOr(trading.ordersVisible, defaults.ordersVisible),
    positionsVisible: boolOr(trading.positionsVisible, defaults.positionsVisible),
    ordersPositionAlignment: enumOr(trading.ordersPositionAlignment, defaults.ordersPositionAlignment, ["left", "center", "right"]),
    extendedPriceLineVisible: boolOr(trading.extendedPriceLineVisible, defaults.extendedPriceLineVisible),
    executionMarkersVisible: boolOr(trading.executionMarkersVisible, defaults.executionMarkersVisible),
    executionLabelsVisible: boolOr(trading.executionLabelsVisible, defaults.executionLabelsVisible),
    chartSnapshotTradingVisible: boolOr(
      trading.chartSnapshotTradingVisible,
      boolOr(trading.ordersOnScreenshotsVisible, defaults.ordersOnScreenshotsVisible)
        && boolOr(trading.executionsOnScreenshotsVisible, defaults.executionsOnScreenshotsVisible)
        && boolOr(trading.positionsOnScreenshotsVisible, defaults.positionsOnScreenshotsVisible),
    ),
    ordersOnScreenshotsVisible: boolOr(trading.ordersOnScreenshotsVisible, defaults.ordersOnScreenshotsVisible),
    executionsOnScreenshotsVisible: boolOr(trading.executionsOnScreenshotsVisible, defaults.executionsOnScreenshotsVisible),
    positionsOnScreenshotsVisible: boolOr(trading.positionsOnScreenshotsVisible, defaults.positionsOnScreenshotsVisible),
  };
}

export function sanitizeAlertSettings(value: unknown): ChartSettings["alerts"] {
  const alerts = isRecord(value) ? value : {};
  const defaults = DEFAULT_CHART_SETTINGS.alerts;
  return {
    alertLineVisible: boolOr(alerts.alertLineVisible, defaults.alertLineVisible),
    alertLineColor: colorOr(alerts.alertLineColor, defaults.alertLineColor),
    onlyActiveAlerts: boolOr(alerts.onlyActiveAlerts, defaults.onlyActiveAlerts),
    alertVolumeEnabled: boolOr(alerts.alertVolumeEnabled, defaults.alertVolumeEnabled),
    alertVolume: numberOr(alerts.alertVolume, defaults.alertVolume, 0, 1),
    autoHideToasts: boolOr(alerts.autoHideToasts, defaults.autoHideToasts),
  };
}

export function sanitizeEventSettings(value: unknown): ChartSettings["events"] {
  const events = isRecord(value) ? value : {};
  const defaults = DEFAULT_CHART_SETTINGS.events;
  return {
    ideasVisible: boolOr(events.ideasVisible, defaults.ideasVisible),
    ideasFilter: enumOr(events.ideasFilter, defaults.ideasFilter, ["all"]),
    economicEventsVisible: boolOr(events.economicEventsVisible, defaults.economicEventsVisible),
    futureEventsOnly: boolOr(events.futureEventsOnly, defaults.futureEventsOnly),
    eventLineVisible: boolOr(events.eventLineVisible, defaults.eventLineVisible),
    eventLineColor: colorOr(events.eventLineColor, defaults.eventLineColor),
    newsVisible: boolOr(events.newsVisible, defaults.newsVisible),
    newsNotificationsVisible: boolOr(events.newsNotificationsVisible, defaults.newsNotificationsVisible),
    dividendsVisible: boolOr(events.dividendsVisible, defaults.dividendsVisible),
    splitsVisible: boolOr(events.splitsVisible, defaults.splitsVisible),
    earningsVisible: boolOr(events.earningsVisible, defaults.earningsVisible),
    earningsBreakVisible: boolOr(events.earningsBreakVisible, defaults.earningsBreakVisible),
  };
}
