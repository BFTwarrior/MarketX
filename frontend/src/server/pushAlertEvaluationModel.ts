import type { PushAlertCondition } from "@/types/pushAlerts";
import type {
  PendingPushAlertDelivery,
  PendingPushAlertTrigger,
  PushDeviceRecord,
  ServerPushAlert,
} from "@/types/pushAlerts";
import { alertArmingRevision } from "@/services/alertConditions";
import { technicalTargetSignature } from "@/services/dynamicAlertTargets";

export const RECURRING_REARM_MS = 60_000;

export interface EvaluationResult {
  devices: number;
  alerts: number;
  triggered: number;
  expired: number;
  skipped: number;
  errors: string[];
  debug?: AlertEvaluationDebug[];
}

export interface AlertEvaluationDebug {
  token: string;
  alertId: string;
  symbol: string;
  condition: PushAlertCondition;
  target: number;
  prev?: number;
  current?: number;
  open?: number;
  high?: number;
  low?: number;
  since?: number;
  candles?: number;
  met?: boolean;
  skipped?: string;
  blocked?: string;
  messageId?: string;
  external?: Array<{ channel: string; ok: boolean; error?: string }>;
}

export interface PriceSnapshot {
  current: number;
  ticks: Array<{ price: number; timestamp: number; receivedAt: number }>;
  receivedThrough: number;
  open?: number;
  high?: number;
  low?: number;
  candles?: unknown[];
}

export type PushAlertState = PushDeviceRecord["alertState"][string];
export type ExternalChannel = "telegram" | "discord";
export type ExternalDeliveryResult = {
  channel: ExternalChannel;
  ok: boolean;
  error?: string;
};
export type ExternalDeliveryCache = Map<
  string,
  Promise<ExternalDeliveryResult>
>;

export interface EvaluationDevice {
  device: PushDeviceRecord;
  alerts: ServerPushAlert[];
  canonical: boolean;
}

export interface DeviceEvaluationSnapshot {
  alerts: ServerPushAlert[];
  activeAlertIds: Set<string>;
  authoritativeIds?: Set<string>;
  retainedForDelivery: boolean;
}

export function alertHasEnabledDestination(
  device: PushDeviceRecord,
  alert: ServerPushAlert,
): boolean {
  return Boolean(
    (device.settingsPush && alert.push) ||
      (device.settingsTelegram && alert.telegram) ||
      (device.settingsDiscord && alert.discord),
  );
}

export function hasEnabledDestination(device: PushDeviceRecord): boolean {
  return (
    device.settingsPush || device.settingsTelegram || device.settingsDiscord
  );
}

export function alertSignature(alert: ServerPushAlert): string {
  return `${alertArmingRevision(
    alert.condition,
    alert.symbol,
    alert.price,
    alert.recurring,
    alert.armingRevision,
  )}:${technicalTargetSignature(alert.technicalTarget)}`;
}

export function committedAlertState(
  base: PushAlertState | undefined,
  signature: string,
  alert: ServerPushAlert,
  candidate: PendingPushAlertTrigger,
  pendingDelivery?: PendingPushAlertDelivery,
): PushAlertState {
  return {
    signature,
    lastTriggeredAt: candidate.triggeredAt,
    lastEvaluatedAt: base?.lastEvaluatedAt ?? candidate.triggeredAt,
    oneTimeFired: !alert.recurring,
    triggerPrice: candidate.triggerPrice,
    targetPrice: candidate.targetPrice,
    // The trigger itself is the newest broker-time cursor.
    lastMarketTimestamp: candidate.triggerEvidence.current.timestamp * 1000,
    triggerEvidence: candidate.triggerEvidence,
    pendingDelivery,
    expiredAt: base?.expiredAt,
  };
}

export function epochSeconds(value: number): number {
  return value >= 100_000_000_000 ? value / 1000 : value;
}

export function epochMillis(value: number): number {
  return value >= 100_000_000_000 ? value : value * 1000;
}

export function shouldEvaluate(device: PushDeviceRecord, alert: ServerPushAlert) {
  const signature = alertSignature(alert);
  const state = device.alertState[alert.id];
  // Pending delivery retains its immutable alert snapshot through edits.
  if (
    !state ||
    (state.signature !== signature && state.pendingDelivery === undefined)
  ) {
    if (
      alert.lastTriggeredAt !== undefined &&
      alert.triggerPrice !== undefined
    ) {
      const lifecycleCursor = Math.max(
        alert.lastTriggeredAt,
        alert.updatedAt,
      );
      return {
        signature,
        state: {
          signature,
          lastTriggeredAt: alert.lastTriggeredAt,
          lastEvaluatedAt: lifecycleCursor,
          lastMarketTimestamp: lifecycleCursor,
          oneTimeFired: !alert.recurring,
          triggerPrice: alert.triggerPrice,
          targetPrice: alert.targetPrice,
          triggerEvidence: alert.triggerEvidence,
        },
      };
    }
    return { signature };
  }
  return { signature, state };
}
