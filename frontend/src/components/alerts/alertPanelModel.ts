import type { Alert, AlertCondition, AlertHistoryEntry } from "@/store/alertStore";
import { alertLogSnapshotKey } from "@/store/alertModel";

export type AlertPanelRecord = Pick<
  Alert,
  | "id"
  | "symbol"
  | "condition"
  | "price"
  | "enabled"
  | "status"
  | "createdAt"
  | "updatedAt"
  | "triggeredAt"
  | "note"
  | "message"
  | "webhook"
  | "technicalTarget"
>;

export const ALERT_PANEL_SORT_FIELDS = [
  "symbol",
  "name",
  "info",
  "createdAt",
  "triggerTime",
] as const;

export type AlertPanelSortField = (typeof ALERT_PANEL_SORT_FIELDS)[number];
export type AlertPanelSortDirection = "asc" | "desc";
export type AlertPanelSort = {
  field: AlertPanelSortField;
  direction: AlertPanelSortDirection;
};

export const DEFAULT_ALERT_PANEL_SORT: AlertPanelSort = {
  field: "createdAt",
  direction: "desc",
};

export type AlertPanelStatusFilter = "all" | "active" | "inactive";

export interface AlertPanelLogRow {
  key: string;
  kind: "triggered" | "expired" | "history";
  time: number;
  symbol: string;
  detail: string;
  alertId?: string;
  name?: string;
  message?: string;
  webhookEnabled?: boolean;
  isPrice?: boolean;
}

export interface AlertLogCsvLabels {
  time: string;
  symbol: string;
  event: string;
  details: string;
  name: string;
  message: string;
  webhook: string;
  history: string;
  triggered: string;
  expired: string;
  enabled: string;
  disabled: string;
  unavailable: string;
}

export interface AlertPanelFilterOptions<T extends AlertPanelRecord = AlertPanelRecord> {
  status: AlertPanelStatusFilter;
  currentSymbol: string | null;
  query: string;
  describe?: (alert: T) => string;
  kind?: "all" | "price";
}

export function selectAlertLogEntries(
  triggered: readonly Alert[],
  expired: readonly Alert[],
  history: readonly AlertHistoryEntry[],
  clearedKeys: readonly string[],
) {
  const cleared = new Set(clearedKeys);
  const visibleTriggered = triggered.filter(
    (alert) => !cleared.has(alertLogSnapshotKey("triggered", alert)),
  );
  const visibleExpired = expired.filter(
    (alert) => !cleared.has(alertLogSnapshotKey("expired", alert)),
  );
  const matchedTriggers = new Set<string>();
  const visibleHistory = history.filter((entry) => {
    if (cleared.has(JSON.stringify(["history", entry.id]))) return false;
    const snapshot = visibleTriggered.find((alert) => alert.id === entry.alertId);
    if (
      snapshot &&
      !matchedTriggers.has(snapshot.id) &&
      timestampMs(snapshot.triggeredAt ?? snapshot.updatedAt) === timestampMs(entry.triggerTime)
    ) {
      matchedTriggers.add(snapshot.id);
      return false;
    }
    return true;
  });
  return { triggered: visibleTriggered, expired: visibleExpired, history: visibleHistory };
}

export function isPriceAlert(alert: Pick<Alert, "technicalTarget">): boolean {
  return alert.technicalTarget === undefined || alert.technicalTarget.kind === "fixed-price";
}

export function isPriceAlertHistoryEntry(
  entry: Pick<AlertHistoryEntry, "alertId" | "triggerTime">,
  relatedAlerts: readonly Pick<Alert, "id" | "technicalTarget">[],
  triggered: readonly Pick<Alert, "id" | "technicalTarget" | "triggeredAt" | "updatedAt">[],
): boolean {
  const snapshot = triggered.find(
    (alert) => alert.id === entry.alertId &&
      timestampMs(alert.triggeredAt ?? alert.updatedAt) === timestampMs(entry.triggerTime),
  );
  const alert = snapshot ?? relatedAlerts.find((item) => item.id === entry.alertId);
  return alert ? isPriceAlert(alert) : false;
}

export function filterAlertPanelRows<T extends AlertPanelRecord>(
  records: readonly T[],
  options: AlertPanelFilterOptions<T>,
): T[] {
  const query = options.query.trim().toLocaleLowerCase();
  const currentSymbol = options.currentSymbol?.trim().toLocaleUpperCase();

  return records.filter((alert) => {
    if (options.status === "active" && !alert.enabled) return false;
    if (options.status === "inactive" && alert.enabled) return false;
    if (currentSymbol && alert.symbol.trim().toLocaleUpperCase() !== currentSymbol) {
      return false;
    }
    if (options.kind === "price" && !isPriceAlert(alert)) return false;
    if (!query) return true;

    const searchable = [
      alert.symbol,
      alert.note ?? "",
      alert.message,
      alert.condition,
      String(alert.price),
      options.describe?.(alert) ?? "",
    ]
      .join(" ")
      .toLocaleLowerCase();
    return searchable.includes(query);
  });
}

function timestampMs(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return value >= 100_000_000_000 ? value : value * 1000;
}

export function latestAlertTriggerTimes(
  alerts: readonly Pick<AlertPanelRecord, "id" | "triggeredAt">[],
  history: readonly Pick<AlertHistoryEntry, "alertId" | "triggerTime">[],
): Map<string, number> {
  const latest = new Map<string, number>();
  for (const entry of history) {
    const time = timestampMs(entry.triggerTime);
    if (time > (latest.get(entry.alertId) ?? 0)) {
      latest.set(entry.alertId, time);
    }
  }
  for (const alert of alerts) {
    const time = timestampMs(alert.triggeredAt);
    if (time > (latest.get(alert.id) ?? 0)) {
      latest.set(alert.id, time);
    }
  }
  return latest;
}

function compareText(left: string, right: string): number {
  return left.localeCompare(right, undefined, { sensitivity: "base" });
}

export function sortAlertPanelRows<T extends AlertPanelRecord>(
  records: readonly T[],
  sort: AlertPanelSort,
  history: readonly Pick<AlertHistoryEntry, "alertId" | "triggerTime">[],
): T[] {
  const triggerTimes = latestAlertTriggerTimes(records, history);
  const indexed = records.map((alert, index) => ({ alert, index }));
  const direction = sort.direction === "asc" ? 1 : -1;

  return indexed
    .sort((left, right) => {
      const a = left.alert;
      const b = right.alert;
      let comparison = 0;

      switch (sort.field) {
        case "symbol":
          comparison = compareText(a.symbol, b.symbol);
          break;
        case "name":
          comparison = compareText(a.note ?? "", b.note ?? "");
          break;
        case "info":
          comparison =
            compareText(a.condition, b.condition) || a.price - b.price;
          break;
        case "createdAt":
          comparison = timestampMs(a.createdAt) - timestampMs(b.createdAt);
          break;
        case "triggerTime":
          comparison =
            (triggerTimes.get(a.id) ?? 0) - (triggerTimes.get(b.id) ?? 0);
          break;
      }

      return comparison === 0
        ? left.index - right.index
        : comparison * direction;
    })
    .map(({ alert }) => alert);
}

function csvCell(value: string): string {
  // Quote CSV syntax separately from spreadsheet formula prefixes.
  const text = /^[\s\u0000-\u001f]*[=+@＝＋＠－-]/u.test(value) ? "'" + value : value;
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

function eventLabel(row: AlertPanelLogRow, labels: AlertLogCsvLabels): string {
  if (row.kind === "triggered") return labels.triggered;
  if (row.kind === "expired") return labels.expired;
  return labels.history;
}

export function serializeAlertLogCsv(
  rows: readonly AlertPanelLogRow[],
  labels: AlertLogCsvLabels,
): string {
  const header = [
    labels.time,
    labels.symbol,
    labels.event,
    labels.details,
    labels.name,
    labels.message,
    labels.webhook,
  ];
  const body = rows.map((row) => [
    row.time > 0 ? new Date(timestampMs(row.time)).toISOString() : "",
    row.symbol,
    eventLabel(row, labels),
    row.detail,
    row.name ?? "",
    row.message ?? "",
    row.webhookEnabled === undefined
      ? labels.unavailable
      : row.webhookEnabled
        ? labels.enabled
        : labels.disabled,
  ]);

  return [header, ...body].map((line) => line.map(csvCell).join(",")).join("\r\n");
}
