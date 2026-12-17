import type {
  PendingPushAlertDelivery,
  PushDeviceRecord,
  ServerPushAlert,
} from "@/types/pushAlerts";
import {
  alertConditionLabel,
  formatAlertNotificationMessage,
} from "@/services/notifications/alertMessage";
import { sendFirebasePush } from "./firebaseAdmin";
import { sendUserIntegrationNotifications } from "./externalNotifications";
import { externalAlertDeliveryKey } from "./pushAlertDeliveryPolicy";
import type {
  AlertEvaluationDebug,
  EvaluationResult,
  ExternalChannel,
  ExternalDeliveryCache,
  ExternalDeliveryResult,
} from "./pushAlertEvaluationModel";

type AlertNotificationMessage = ReturnType<
  typeof formatAlertNotificationMessage
>;

async function deliverExternalOnce({
  cache,
  channel,
  device,
  alert,
  delivery,
}: {
  cache: ExternalDeliveryCache;
  channel: ExternalChannel;
  device: PushDeviceRecord;
  alert: ServerPushAlert;
  delivery: PendingPushAlertDelivery;
}): Promise<ExternalDeliveryResult> {
  const key = externalAlertDeliveryKey(delivery.eventId, channel);
  const existing = cache.get(key);
  if (existing) return existing;

  const work = sendUserIntegrationNotifications(
    device.deliveryToken,
    {
      alertId: alert.id,
      symbol: alert.symbol,
      condition: alert.condition,
      conditionLabel: alertConditionLabel(alert.condition, alert.technicalTarget),
      targetPrice: delivery.candidate.targetPrice,
      triggerPrice: delivery.candidate.triggerPrice,
      note: alert.note,
      triggeredAt: delivery.candidate.triggeredAt,
      timeZone:
        delivery.notificationTimeZone ??
        device.notificationTimeZone ??
        "UTC",
      source: "closed-browser-worker",
    },
    {
      telegram: channel === "telegram",
      discord: channel === "discord",
    },
  )
    .then((items): ExternalDeliveryResult => {
      const item = items.find((candidate) => candidate.channel === channel);
      return item
        ? { channel, ok: item.ok, error: item.error }
        : { channel, ok: false, error: `${channel} returned no delivery result` };
    })
    .catch((error): ExternalDeliveryResult => ({
      channel,
      ok: false,
      error: error instanceof Error ? error.message : `${channel} send failed`,
    }));
  cache.set(key, work);
  const outcome = await work;
  if (!outcome.ok && cache.get(key) === work) cache.delete(key);
  return outcome;
}

async function sendPushDelivery(params: {
  device: PushDeviceRecord;
  alert: ServerPushAlert;
  delivery: PendingPushAlertDelivery;
  message: AlertNotificationMessage;
  canSendFirebase: boolean;
  debugEntry: AlertEvaluationDebug;
  result: EvaluationResult;
}): Promise<boolean> {
  const {
    device,
    alert,
    delivery,
    message,
    canSendFirebase,
    debugEntry,
    result,
  } = params;
  const { candidate } = delivery;
  try {
    if (!canSendFirebase) {
      throw new Error("Firebase Admin is not configured.");
    }
    debugEntry.messageId = await sendFirebasePush({
      token: device.token,
      title: message.title,
      body: message.body,
      data: {
        alertId: alert.id,
        symbol: alert.symbol,
        condition: alert.condition,
        targetPrice: String(candidate.targetPrice),
        triggerPrice: String(candidate.triggerPrice),
        triggeredAt: String(candidate.triggeredAt),
        timeZone:
          delivery.notificationTimeZone ?? device.notificationTimeZone ?? "UTC",
        source: "server-worker",
      },
    });
    return true;
  } catch (error) {
    result.errors.push(
      `${alert.symbol}/${alert.id}/push: ${error instanceof Error ? error.message : "push send failed"}`,
    );
    return false;
  }
}

async function sendExternalDeliveries(params: {
  device: PushDeviceRecord;
  alert: ServerPushAlert;
  delivery: PendingPushAlertDelivery;
  debugEntry: AlertEvaluationDebug;
  result: EvaluationResult;
  externalCache: ExternalDeliveryCache;
  telegram: boolean;
  discord: boolean;
}): Promise<{ telegram: boolean; discord: boolean }> {
  let { telegram, discord } = params;
  const externalResults: ExternalDeliveryResult[] = [];
  for (const channel of ["telegram", "discord"] as const) {
    if (channel === "telegram" ? !telegram : !discord) continue;
    const item = await deliverExternalOnce({
      cache: params.externalCache,
      channel,
      device: params.device,
      alert: params.alert,
      delivery: params.delivery,
    });
    externalResults.push(item);
    if (item.ok) {
      if (channel === "telegram") telegram = false;
      else discord = false;
    } else {
      params.result.errors.push(
        `${params.alert.symbol}/${params.alert.id}/${item.channel}: ${item.error ?? "external send failed"}`,
      );
    }
  }
  if (externalResults.length > 0) {
    params.debugEntry.external = [
      ...(params.debugEntry.external ?? []),
      ...externalResults,
    ];
  }
  return { telegram, discord };
}

export async function deliverTriggerNotifications({
  device,
  alert,
  delivery,
  canSendFirebase,
  debugEntry,
  result,
  externalCache,
}: {
  device: PushDeviceRecord;
  alert: ServerPushAlert;
  delivery: PendingPushAlertDelivery;
  canSendFirebase: boolean;
  debugEntry: AlertEvaluationDebug;
  result: EvaluationResult;
  externalCache: ExternalDeliveryCache;
}): Promise<PendingPushAlertDelivery | undefined> {
  const { candidate } = delivery;
  const message = formatAlertNotificationMessage({
    symbol: alert.symbol,
    condition: alert.condition,
    technicalTarget: alert.technicalTarget,
    targetPrice: candidate.targetPrice,
    triggerPrice: candidate.triggerPrice,
    triggeredAt: candidate.triggeredAt,
    timeZone:
      delivery.notificationTimeZone ??
      device.notificationTimeZone ??
      "UTC",
    note: alert.note,
    message: alert.message,
    source: "closed-browser-worker",
  });
  let push = delivery.push;
  if (push) {
    const delivered = await sendPushDelivery({
      device,
      alert,
      delivery,
      message,
      canSendFirebase,
      debugEntry,
      result,
    });
    if (delivered) push = false;
  }
  const external = await sendExternalDeliveries({
    device,
    alert,
    delivery,
    debugEntry,
    result,
    externalCache,
    telegram: delivery.telegram,
    discord: delivery.discord,
  });
  return push || external.telegram || external.discord
    ? {
        ...delivery,
        push,
        telegram: external.telegram,
        discord: external.discord,
      }
    : undefined;
}
