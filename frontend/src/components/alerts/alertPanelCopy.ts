import type { AppLanguage } from "@/i18n/localization";
import { zhAlertPanelCopy } from "./zhAlertPanelCopy";
import { zhTwAlertPanelCopy } from "./zhTwAlertPanelCopy";
import { jaAlertPanelCopy } from "./jaAlertPanelCopy";
import { viAlertPanelCopy } from "./viAlertPanelCopy";
import { koAlertPanelCopy } from "./koAlertPanelCopy";

export const ALERT_PANEL_LANGUAGES = [
  "en",
  "zh",
  "zh-TW",
  "ja",
  "vi",
  "ko",
] as const satisfies readonly AppLanguage[];

const ENGLISH_COPY = {
  alerts: "Alerts",
  log: "Log",
  alertsEmpty: "When your conditions are met, alerts will notify you immediately. Create an alert to get started.",
  logEmpty: "No alerts have been triggered yet. If one triggers, it will appear here.",
  noAlerts: "No alerts found.",
  creationBlockedReplay: "Alert creation is disabled during Replay",
  deleteAllAlerts: "Delete all alerts",
  deleteAllConfirmTitle: "Delete all alerts?",
  deleteAllConfirmDescription: "This removes {count} alerts.",
  noLogMatches: "No log events match these filters.",
  editAlert: "Edit alert",
  drawingTarget: "Drawing target",
  dynamicLine: "Dynamic line",
  channel: "Channel",
  targetInactive: "Inactive",
  enableAlert: "Enable alert",
  disableAlert: "Disable alert",
  deleteAlert: "Delete alert",
  restartAlert: "Re-arm alert",
  csvTime: "Time",
  csvSymbol: "Symbol",
  csvEvent: "Event",
  csvDetails: "Details",
  createAlert: "Create alert",
  search: "Search",
  searchAlerts: "Search alerts",
  sort: "Sort",
  more: "More",
  clearLog: "Clear log",
  allCount: "All ({count})",
  activeCount: "Active ({count})",
  inactiveCount: "Inactive ({count})",
  currentSymbol: "Current symbol",
  currentTimeframe: "Current timeframe",
  currentTimeframeUnavailable: "Alert timeframes are not stored.",
  eventType: "Type",
  allTypes: "All types",
  price: "Price",
  technicalIndicators: "Technical indicators",
  watchlist: "Watchlist",
  alertQuota: "Alert quota",
  quotaUnavailable: "Quota information unavailable",
  unavailable: "Unavailable",
  restartInactive: "Restart all inactive alerts",
  pauseAll: "Pause all alerts",
  deleteInactive: "Delete all inactive alerts",
  deleteInactiveConfirmTitle: "Delete inactive alerts?",
  deleteInactiveConfirmDescription: "This removes {count} inactive alerts.",
  confirmDelete: "Delete",
  displayOptions: "Display",
  customName: "Custom name",
  message: "Message",
  sourceIcon: "Source icon",
  symbolLogo: "Symbol logo",
  lastTriggered: "Last triggered",
  sortSymbol: "Symbol",
  openSymbol: "Select symbol on chart",
  close: "Close",
  sortName: "Name",
  sortInfo: "Info",
  sortCreatedAt: "Creation date",
  sortTriggerTime: "Trigger time",
  ascending: "Ascending",
  descending: "Descending",
  filterEvents: "Filter events",
  downloadCsv: "Download log as CSV",
  webhookStatus: "Webhook setting",
  webhookEnabled: "Webhook enabled",
  webhookDisabled: "Webhook disabled",
  alertSettings: "Alert settings",
  notificationSettings: "Notification settings",
  appPopup: "App popup",
  sound: "Sound",
  browser: "Browser",
  browserUnavailable: "Browser unavailable",
  browserBlocked: "Browser blocked",
  push: "Push notifications",
  pushEnabling: "Push enabling…",
  pushUnavailable: "Push unavailable",
  pushNotConfigured: "Push not configured",
  pushBlocked: "Push blocked",
  telegram: "Telegram",
  telegramNotConnected: "Telegram · not connected",
  discord: "Discord",
  discordNotConnected: "Discord · not connected",
  allNotifications: "Notifications",
  onlyOnce: "Only once",
  repeating: "Repeating",
  noExpiry: "No expiry",
  triggered: "Triggered",
  expired: "Expired",
  history: "History",
  inactive: "Inactive",
  active: "Active",
  enabled: "Enabled",
  disabled: "Disabled",
  unavailableSetting: "Setting unavailable",
} as const;

export type AlertPanelCopyKey = keyof typeof ENGLISH_COPY;
type AlertPanelCopy = Record<AlertPanelCopyKey, string>;

export const ALERT_PANEL_COPY: Record<AppLanguage, AlertPanelCopy> = {
  en: ENGLISH_COPY,
  zh: zhAlertPanelCopy,
  "zh-TW": zhTwAlertPanelCopy,
  ja: jaAlertPanelCopy,
  vi: viAlertPanelCopy,
  ko: koAlertPanelCopy,
};

export function getAlertPanelCopy(
  language: AppLanguage,
  key: AlertPanelCopyKey,
  variables?: Record<string, string | number>,
): string {
  let value = ALERT_PANEL_COPY[language][key];
  if (variables) {
    for (const [name, replacement] of Object.entries(variables)) {
      value = value.replaceAll("{" + name + "}", String(replacement));
    }
  }
  return value;
}
