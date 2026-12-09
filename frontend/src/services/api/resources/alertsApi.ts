import {
  deleteJson,
  getJson,
  patchJson,
  postJson,
} from "../client";
import type {
  Alert,
  AlertCondition,
  AlertExpiryKind,
  AlertHistoryEntry,
  AlertNotificationSchedule,
} from "../../../store/alertModel";
import {
  ALERT_EXPIRY_KINDS,
  alertChannelsFromFlags,
} from "../../../store/alertModel";
import type { DrawingAlertSnapshot } from "../../../components/chart/drawing/alerts/drawingAlertCapabilities";
import type {
  TechnicalAlertEvidence,
  TechnicalAlertTarget,
} from "../../../types/technicalAlerts";
import {
  sanitizeTechnicalAlertEvidence,
  sanitizeTechnicalAlertTarget,
} from "../../dynamicAlertTargets";
import { normalizeAlertSymbol } from "../../alertSymbols";
import {
  isAlertCondition,
  sanitizeAlertMessage,
  sanitizeAlertNote,
  sanitizeAlertSource,
} from "../../alertValidation";

export interface BackendAlertChannels {
  /** Optional so a new frontend can talk to a pre-Phase-1 backend. */
  toast?: boolean;
  sound: boolean;
  email?: boolean;
  emailPlain?: boolean;
  webhook?: boolean;
  browser: boolean;
  push: boolean;
  telegram: boolean;
  discord: boolean;
}

export interface BackendAlert {
  id: string;
  clientId?: string;
  symbol: string;
  condition: AlertCondition;
  price: number;
  note?: string;
  status: "active" | "triggered" | "expired";
  enabled: boolean;
  locked: boolean;
  recurring: boolean;
  expiryKind?: AlertExpiryKind;
  expiresAt?: string | null;
  expiredAt?: string;
  message?: string;
  messageCustom?: boolean;
  notificationSchedule?: AlertNotificationSchedule;
  channels: BackendAlertChannels;
  triggerPrice?: number;
  triggeredAt?: string;
  createdAt: string;
  updatedAt: string;
  source?: DrawingAlertSnapshot;
  technicalTarget?: TechnicalAlertTarget;
  armingRevision?: number;
}

export interface BackendAlertEvent {
  id: string;
  alertId: string;
  symbol: string;
  condition: AlertCondition;
  targetPrice: number;
  triggerPrice: number;
  triggeredAt: string;
  delivered: boolean;
  armingRevision?: number;
  evidence?: TechnicalAlertEvidence;
}

export interface BackendAlertSnapshot {
  alerts: BackendAlert[];
  triggeredAlerts: BackendAlert[];
  expiredAlerts?: BackendAlert[];
  history: BackendAlertEvent[];
}

export interface BackendAlertCreate {
  clientId: string;
  symbol: string;
  condition: AlertCondition;
  price: number;
  note?: string;
  recurring: boolean;
  enabled: boolean;
  locked: boolean;
  expiryKind: AlertExpiryKind;
  expiresAt?: string | null;
  message?: string;
  messageCustom?: boolean;
  notificationSchedule?: AlertNotificationSchedule;
  channels: BackendAlertChannels;
  source?: DrawingAlertSnapshot;
  technicalTarget?: TechnicalAlertTarget;
  armingRevision: number;
}

export interface BackendAlertPatch {
  symbol?: string;
  condition?: AlertCondition;
  price?: number;
  note?: string;
  status?: "active" | "expired";
  enabled?: boolean;
  locked?: boolean;
  recurring?: boolean;
  expiryKind?: AlertExpiryKind;
  expiresAt?: string | null;
  message?: string;
  messageCustom?: boolean;
  notificationSchedule?: AlertNotificationSchedule;
  channels?: Partial<BackendAlertChannels>;
  technicalTarget?: TechnicalAlertTarget;
  armingRevision?: number;
}

export interface BackendTriggerResponse {
  alert?: BackendAlert;
  event: BackendAlertEvent;
  alreadyTriggered?: boolean;
}

export interface BackendPushToken {
  id: string;
  fcmToken: string;
  platform: "web" | "android" | "ios";
  permission: NotificationPermission;
  createdAt: string;
  lastSeenAt: string;
}

function encodePath(value: string): string {
  return encodeURIComponent(value);
}

function epochSeconds(value: string): number {
  const millis = Date.parse(value);
  return Number.isFinite(millis) ? millis / 1000 : Number.NaN;
}

function isPositiveFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function validChannels(value: BackendAlertChannels | undefined): boolean {
  if (!value) return false;
  if (
    typeof value.sound !== "boolean" ||
    typeof value.browser !== "boolean" ||
    typeof value.push !== "boolean" ||
    typeof value.telegram !== "boolean" ||
    typeof value.discord !== "boolean"
  ) {
    return false;
  }
  // New fields are optional so a pre-Phase-1 backend remains readable.
  for (const key of ["toast", "email", "emailPlain", "webhook"] as const) {
    if (value[key] !== undefined && typeof value[key] !== "boolean") {
      return false;
    }
  }
  return true;
}

export function backendAlertToLocal(row: BackendAlert): Alert {
  const identity = row.clientId || row.id;
  const symbol = normalizeAlertSymbol(row.symbol);
  if (!identity || !symbol) {
    throw new Error("Backend alert has an invalid identity or symbol.");
  }
  if (!isAlertCondition(row.condition)) {
    throw new Error(`Backend alert ${identity} has an invalid condition.`);
  }
  if (!isPositiveFinite(row.price)) {
    throw new Error(`Backend alert ${identity} has an invalid target price.`);
  }
  if (!["active", "triggered", "expired"].includes(row.status)) {
    throw new Error(`Backend alert ${identity} has an invalid status.`);
  }
  if (
    typeof row.enabled !== "boolean" ||
    typeof row.locked !== "boolean" ||
    typeof row.recurring !== "boolean" ||
    !validChannels(row.channels)
  ) {
    throw new Error(`Backend alert ${identity} has invalid flags or channels.`);
  }
  const technicalTarget = sanitizeTechnicalAlertTarget(row.technicalTarget);
  if (row.technicalTarget !== undefined && !technicalTarget) {
    throw new Error(`Backend alert ${identity} has an invalid technical target.`);
  }
  const source = sanitizeAlertSource(row.source);
  if (row.source !== undefined && !source) {
    throw new Error(`Backend alert ${identity} has an invalid drawing source.`);
  }
  if (row.triggerPrice !== undefined && !isPositiveFinite(row.triggerPrice)) {
    throw new Error(`Backend alert ${identity} has an invalid trigger price.`);
  }
  const createdAt = epochSeconds(row.createdAt);
  const updatedAt = epochSeconds(row.updatedAt);
  if (!isPositiveFinite(createdAt) || !isPositiveFinite(updatedAt)) {
    throw new Error(`Backend alert ${identity} has invalid timestamps.`);
  }
  const triggeredAt = row.triggeredAt
    ? epochSeconds(row.triggeredAt)
    : undefined;
  const expiredAt = row.expiredAt ? epochSeconds(row.expiredAt) : undefined;
  if (
    (triggeredAt !== undefined && !isPositiveFinite(triggeredAt)) ||
    (expiredAt !== undefined && !isPositiveFinite(expiredAt))
  ) {
    throw new Error(`Backend alert ${identity} has invalid lifecycle timestamps.`);
  }
  let expiryKind: AlertExpiryKind = ALERT_EXPIRY_KINDS.includes(
    row.expiryKind as AlertExpiryKind,
  )
    ? (row.expiryKind as AlertExpiryKind)
    : "never";
  let expiresAt =
    typeof row.expiresAt === "string" && row.expiresAt.trim()
      ? epochSeconds(row.expiresAt)
      : null;
  if (expiresAt !== null && !isPositiveFinite(expiresAt)) {
    throw new Error(`Backend alert ${identity} has an invalid expiry timestamp.`);
  }
  if (expiryKind === "never") {
    expiresAt = null;
  } else if (expiresAt === null) {
    expiryKind = "never";
  }
  const message = sanitizeAlertMessage(row.message) ?? "";
  const messageCustom = row.messageCustom ?? message.length > 0;
  const notificationSchedule: AlertNotificationSchedule =
    row.notificationSchedule?.mode === "24/7" ||
    row.notificationSchedule?.mode === "custom"
      ? row.notificationSchedule
      : { mode: "24/7" };
  const channelFlags = {
    toast: row.channels.toast ?? true,
    sound: row.channels.sound,
    email: row.channels.email ?? false,
    emailPlain: row.channels.emailPlain ?? false,
    webhook: row.channels.webhook ?? false,
    browser: row.channels.browser,
    push: row.channels.push,
    telegram: row.channels.telegram,
    discord: row.channels.discord,
  };
  return {
    id: identity,
    symbol,
    condition: row.condition,
    price: row.price,
    status: row.status,
    enabled: row.enabled,
    locked: row.locked,
    createdAt,
    updatedAt,
    triggeredAt,
    expiredAt,
    triggerPrice: row.triggerPrice,
    note: sanitizeAlertNote(row.note),
    recurring: row.recurring,
    expiryKind,
    expiresAt,
    message,
    messageCustom,
    notificationSchedule,
    ...channelFlags,
    channels: alertChannelsFromFlags(channelFlags),
    source,
    technicalTarget,
    armingRevision:
      typeof row.armingRevision === "number" && Number.isFinite(row.armingRevision)
        ? Math.max(1, Math.trunc(row.armingRevision))
        : Math.max(1, Math.trunc(updatedAt)),
  };
}

export function backendAlertEventToLocal(
  row: BackendAlertEvent,
): AlertHistoryEntry {
  const symbol = normalizeAlertSymbol(row.symbol);
  if (!row.id || !row.alertId || !symbol) {
    throw new Error("Backend alert event has an invalid identity or symbol.");
  }
  if (!isAlertCondition(row.condition)) {
    throw new Error(`Backend alert event ${row.id} has an invalid condition.`);
  }
  if (
    !isPositiveFinite(row.targetPrice) ||
    !isPositiveFinite(row.triggerPrice)
  ) {
    throw new Error(`Backend alert event ${row.id} has invalid prices.`);
  }
  const triggerTime = epochSeconds(row.triggeredAt);
  if (!isPositiveFinite(triggerTime)) {
    throw new Error(`Backend alert event ${row.id} has an invalid timestamp.`);
  }
  const evidence = sanitizeTechnicalAlertEvidence(row.evidence);
  if (row.evidence !== undefined && !evidence) {
    throw new Error(`Backend alert event ${row.id} has invalid evidence.`);
  }
  return {
    id: row.id,
    alertId: row.alertId,
    symbol,
    condition: row.condition,
    targetPrice: row.targetPrice,
    triggerPrice: row.triggerPrice,
    triggerTime,
    ...(evidence ? { evidence } : {}),
  };
}

function channels(alert: Alert): BackendAlertChannels {
  return {
    toast: alert.toast,
    sound: alert.sound,
    email: alert.email,
    emailPlain: alert.emailPlain,
    webhook: alert.webhook,
    browser: alert.browser,
    push: alert.push,
    telegram: alert.telegram,
    discord: alert.discord,
  };
}

function isoFromEpochSeconds(value: number | null): string | null {
  if (value === null || !Number.isFinite(value) || value <= 0) return null;
  return new Date(value * 1000).toISOString();
}

export function localAlertToCreate(alert: Alert): BackendAlertCreate {
  const source = sanitizeAlertSource(alert.source);
  return {
    clientId: alert.id,
    symbol: normalizeAlertSymbol(alert.symbol),
    condition: alert.condition,
    price: alert.price,
    note: sanitizeAlertNote(alert.note),
    recurring: alert.recurring,
    enabled: alert.enabled,
    locked: alert.locked,
    expiryKind: alert.expiryKind,
    expiresAt: isoFromEpochSeconds(alert.expiresAt),
    message: alert.message,
    messageCustom: alert.messageCustom,
    notificationSchedule: alert.notificationSchedule,
    channels: channels(alert),
    ...(source ? { source } : {}),
    ...(alert.technicalTarget ? { technicalTarget: alert.technicalTarget } : {}),
    armingRevision: alert.armingRevision,
  };
}

export function localAlertToPatch(alert: Alert): BackendAlertPatch {
  return {
    symbol: normalizeAlertSymbol(alert.symbol),
    condition: alert.condition,
    price: alert.price,
    note: alert.note ?? "",
    enabled: alert.enabled,
    locked: alert.locked,
    recurring: alert.recurring,
    expiryKind: alert.expiryKind,
    expiresAt: isoFromEpochSeconds(alert.expiresAt),
    message: alert.message,
    messageCustom: alert.messageCustom,
    notificationSchedule: alert.notificationSchedule,
    channels: channels(alert),
    technicalTarget: alert.technicalTarget,
    armingRevision: alert.armingRevision,
  };
}

export async function listAlerts(status?: "active" | "triggered" | "expired"): Promise<BackendAlert[]> {
  const query = status ? `?status=${status}` : "";
  return getJson<BackendAlert[]>(`alerts${query}`);
}

export async function createAlert(payload: BackendAlertCreate): Promise<BackendAlert> {
  return postJson<BackendAlert>("alerts", payload);
}

export async function patchAlert(id: string, payload: BackendAlertPatch): Promise<BackendAlert> {
  return patchJson<BackendAlert>(`alerts/${encodePath(id)}`, payload);
}

export async function deleteAlert(id: string): Promise<void> {
  await deleteJson<{ ok: boolean }>(`alerts/${encodePath(id)}`);
}

export async function triggerAlert(
  id: string,
  triggerPrice: number,
  targetPrice?: number,
  evidence?: TechnicalAlertEvidence,
  armingRevision?: number,
): Promise<BackendTriggerResponse> {
  return postJson<BackendTriggerResponse>(`alerts/${encodePath(id)}/trigger`, {
    triggerPrice,
    ...(targetPrice !== undefined ? { targetPrice } : {}),
    ...(evidence?.previous ? { previous: evidence.previous } : {}),
    current: evidence?.current ?? {
      price: triggerPrice,
      timestamp: Date.now() / 1000,
    },
    ...(armingRevision !== undefined ? { armingRevision } : {}),
  });
}

export async function listAlertEvents(id: string): Promise<BackendAlertEvent[]> {
  return getJson<BackendAlertEvent[]>(`alerts/${encodePath(id)}/events`);
}

export async function listAlertHistory(): Promise<BackendAlertEvent[]> {
  return getJson<BackendAlertEvent[]>("alerts/history");
}

export async function clearAlertHistory(): Promise<void> {
  await deleteJson<{ ok: boolean }>("alerts/history");
}

export async function registerPushToken(payload: {
  fcmToken: string;
  platform?: "web" | "android" | "ios";
  permission: NotificationPermission;
}): Promise<BackendPushToken> {
  return postJson<BackendPushToken>("push/tokens", {
    platform: "web",
    ...payload,
  });
}

export async function deletePushToken(token: string): Promise<void> {
  await deleteJson<{ ok: boolean }>(`push/tokens/${encodePath(token)}`);
}
