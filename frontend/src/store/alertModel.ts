"use client";

import type { DrawingAlertSnapshot } from "@/components/chart/drawing/alerts/drawingAlertCapabilities";
import type {
  TechnicalAlertEvidence,
  TechnicalAlertTarget,
} from "@/types/technicalAlerts";

/**
 * The alert domain's vocabulary: what an alert is, what states it can be in, the
 * labels and symbols each condition renders as, the storage key and limits, and
 * the default settings a fresh install starts from.
 *
 * Extracted from `alertStore.ts`. That file is the alert *machine* (atoms, sync
 * queue, remote reconciliation); this one is the *shape* — no atoms, no I/O, so
 * anything that only needs to talk about alerts can import it without pulling in
 * the store.
 *
 * Rule for future work: types and constants only. No atom, no storage access.
 */

export type AlertCondition = "above" | "below" | "crossUp" | "crossDown";
export type AlertStatus = "active" | "triggered" | "expired";

/**
 * TradingView's "expiration time" presets (see the 2026-10-24 v2 capture):
 * never / end of day / one week / one month (default) / custom date.
 */
export type AlertExpiryKind =
  | "never"
  | "endOfDay"
  | "oneWeek"
  | "oneMonth"
  | "custom";

/**
 * Per-alert notification channels. `popup` is TradingView's "Show pop-up notifications"
 * and maps to the legacy `toast` flag. `email`, `emailPlain` and `webhook`
 * are TradingView channels whose delivery is implemented in a later phase;
 * `browser`, `push`, `telegram` and `discord` are additional notification channels.
 */
export type AlertChannel =
  | "popup"
  | "sound"
  | "email"
  | "emailPlain"
  | "webhook"
  | "browser"
  | "push"
  | "telegram"
  | "discord";

export const ALERT_CHANNELS: readonly AlertChannel[] = [
  "popup",
  "sound",
  "email",
  "emailPlain",
  "webhook",
  "browser",
  "push",
  "telegram",
  "discord",
];

export const ALERT_EXPIRY_KINDS: readonly AlertExpiryKind[] = [
  "never",
  "endOfDay",
  "oneWeek",
  "oneMonth",
  "custom",
];

/** TV "notification schedule"; only the 24/7 default is wired in Phase 1. */
export interface AlertNotificationSchedule {
  mode: "24/7" | "custom";
  /** Reserved for Phase 3 (custom windows); not rendered or evaluated yet. */
  windows?: Array<{ days: number[]; from: string; to: string }>;
}

export interface AlertChannelFlags {
  toast: boolean;
  sound: boolean;
  email: boolean;
  emailPlain: boolean;
  webhook: boolean;
  browser: boolean;
  push: boolean;
  telegram: boolean;
  discord: boolean;
}

const CHANNEL_FLAG: Record<AlertChannel, keyof AlertChannelFlags> = {
  popup: "toast",
  sound: "sound",
  email: "email",
  emailPlain: "emailPlain",
  webhook: "webhook",
  browser: "browser",
  push: "push",
  telegram: "telegram",
  discord: "discord",
};

/** Derive the TV-style channel list from the persisted boolean flags. */
export function alertChannelsFromFlags(flags: AlertChannelFlags): AlertChannel[] {
  return ALERT_CHANNELS.filter((channel) => flags[CHANNEL_FLAG[channel]]);
}

/** Convert a TV-style channel selection into the persisted boolean flags. */
export function alertChannelFlags(channels: readonly AlertChannel[]): AlertChannelFlags {
  const selected = new Set(channels);
  return {
    toast: selected.has("popup"),
    sound: selected.has("sound"),
    email: selected.has("email"),
    emailPlain: selected.has("emailPlain"),
    webhook: selected.has("webhook"),
    browser: selected.has("browser"),
    push: selected.has("push"),
    telegram: selected.has("telegram"),
    discord: selected.has("discord"),
  };
}

export function defaultAlertMessage(
  symbol: string,
  condition: AlertCondition,
  price: number,
): string {
  return `${symbol} ${CONDITION_LABEL[condition]} ${price}`;
}

/**
 * Resolve one of TradingView's expiry presets into an absolute epoch-seconds
 * timestamp. `custom` returns `customMs` when valid, otherwise null.
 */
export function expiresAtForExpiryKind(
  kind: AlertExpiryKind,
  nowMs = Date.now(),
  customMs?: number,
): number | null {
  switch (kind) {
    case "never":
      return null;
    case "endOfDay": {
      const end = new Date(nowMs);
      end.setHours(23, 59, 0, 0);
      return end.getTime() / 1000;
    }
    case "oneWeek":
      return (nowMs + 7 * 24 * 60 * 60 * 1000) / 1000;
    case "oneMonth":
      return (nowMs + 30 * 24 * 60 * 60 * 1000) / 1000;
    case "custom":
      return typeof customMs === "number" &&
        Number.isFinite(customMs) &&
        customMs > 0
        ? customMs / 1000
        : null;
  }
}

/** True when a scheduled expiry has been reached. */
export function isAlertExpired(
  alert: Pick<Alert, "expiresAt">,
  nowMs = Date.now(),
): boolean {
  return (
    alert.expiresAt !== null &&
    Number.isFinite(alert.expiresAt) &&
    alert.expiresAt * 1000 <= nowMs
  );
}

export interface Alert {
  id: string;
  symbol: string;
  condition: AlertCondition;
  price: number;
  status: AlertStatus;
  enabled: boolean;
  locked: boolean;
  createdAt: number;
  updatedAt: number;
  /** Stable evaluator baseline; changes only when the alert is re-armed. */
  armingRevision: number;
  triggeredAt?: number;
  expiredAt?: number;
  triggerPrice?: number;
  evaluatedTargetPrice?: number;
  triggerEvidence?: TechnicalAlertEvidence;
  note?: string;
  recurring: boolean;
  /** TradingView expiry preset; `never` + null preserves legacy behaviour. */
  expiryKind: AlertExpiryKind;
  /** Absolute expiry in epoch seconds; null only when expiryKind is `never`. */
  expiresAt: number | null;
  /** Independent editable message; empty means "use the template". */
  message: string;
  /** When true, condition edits must not regenerate `message`. */
  messageCustom: boolean;
  /** Derived TV-style channel list; kept in sync with the boolean flags. */
  channels: AlertChannel[];
  /** TV "notification schedule"; Phase 1 only persists the 24/7 default. */
  notificationSchedule: AlertNotificationSchedule;
  /** Legacy channel flags (popup uses `toast`). */
  toast: boolean;
  sound: boolean;
  email: boolean;
  emailPlain: boolean;
  webhook: boolean;
  browser: boolean;
  push: boolean;
  telegram: boolean;
  discord: boolean;
  /** Immutable provenance for fixed-price or versioned geometry evaluation. */
  source?: DrawingAlertSnapshot;
  /** Immutable versioned geometry. `price` remains its creation-time preview. */
  technicalTarget?: TechnicalAlertTarget;
}

export interface AlertHistoryEntry {
  id: string;
  alertId: string;
  symbol: string;
  condition: AlertCondition;
  targetPrice: number;
  triggerPrice: number;
  triggerTime: number;
  evidence?: TechnicalAlertEvidence;
}

export interface AlertSettings {
  toast: boolean;
  sound: boolean;
  browser: boolean;
  push: boolean;
  telegram: boolean;
  discord: boolean;
}

export interface CreateAlertInput {
  symbol: string;
  condition: AlertCondition;
  price: number;
  note?: string;
  recurring?: boolean;
  /** TradingView expiry preset. Legacy callers omit it; the store defaults to never. */
  expiryKind?: AlertExpiryKind;
  /** Absolute expiry in epoch seconds. Required for non-never presets unless derived. */
  expiresAt?: number | null;
  /** Independent editable message; empty means "use the template". */
  message?: string;
  messageCustom?: boolean;
  /** Per-alert channel selection. Omitted = inherit global notification settings. */
  channels?: AlertChannel[];
  /** TV "notification schedule"; omitted = 24/7. */
  notificationSchedule?: AlertNotificationSchedule;
  source?: DrawingAlertSnapshot;
  technicalTarget?: TechnicalAlertTarget;
}

/** Human-readable operator for a condition. */
export const CONDITION_LABEL: Record<AlertCondition, string> = {
  above: "Price above",
  below: "Price below",
  crossUp: "Crossing up",
  crossDown: "Crossing down",
};

export const CONDITION_SYMBOL: Record<AlertCondition, string> = {
  above: "≥",
  below: "≤",
  crossUp: "↗",
  crossDown: "↘",
};

export const STORAGE_KEY = "alerts";
export const MAX_HISTORY = 200;
export const MAX_TRIGGERED = 50;
export const MAX_ALERT_NOTE_LENGTH = 500;
export const MAX_ALERT_MESSAGE_LENGTH = 500;
/** Recurring alerts re-arm after this gap so one cross doesn't fire every tick. */
export const RECURRING_REARM_MS = 60_000;

export function epochMillis(value: number | undefined): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return value >= 100_000_000_000 ? value : value * 1000;
}

export function alertLogSnapshotKey(
  kind: "triggered" | "expired",
  alert: Pick<Alert, "id" | "triggeredAt" | "expiredAt" | "updatedAt">,
): string {
  const time = kind === "triggered" ? alert.triggeredAt : alert.expiredAt;
  return JSON.stringify([kind, alert.id, epochMillis(time ?? alert.updatedAt) ?? 0]);
}

export interface PersistShape {
  alerts: Alert[];
  triggeredAlerts: Alert[];
  expiredAlerts: Alert[];
  history: AlertHistoryEntry[];
  clearedLogKeys?: string[];
  settings: AlertSettings;
}

export const DEFAULT_SETTINGS: AlertSettings = {
  toast: true,
  sound: true,
  browser: false,
  push: false,
  telegram: false,
  discord: false,
};
