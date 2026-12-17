import type {
  PendingPushAlertDelivery,
  PendingPushAlertTrigger,
  PushDeviceRecord,
  ServerPushAlert,
} from "@/types/pushAlerts";
import { acknowledgeCanonicalAlertTrigger } from "./canonicalAlertTrigger";
import { persistBeforeNotification } from "./pushAlertLifecycle";
import { createPendingPushAlertDelivery } from "./pushAlertDeliveryPolicy";
import { updatePushDevice } from "./pushAlertStore";
import { pushAlertStateCursor } from "./pushAlertStateMerge";
import { deliverTriggerNotifications } from "./pushAlertNotifications";
import {
  committedAlertState,
  shouldEvaluate,
  type AlertEvaluationDebug,
  type DeviceEvaluationSnapshot,
  type EvaluationResult,
  type ExternalDeliveryCache,
  type PriceSnapshot,
  type PushAlertState,
} from "./pushAlertEvaluationModel";
import {
  evaluatePrice,
  type PriceEvaluationResult,
} from "./pushAlertPriceEvaluation";

interface DeviceEvaluationContext {
  device: PushDeviceRecord;
  deliveryToken: string;
  snapshot: DeviceEvaluationSnapshot;
  prices: Record<string, PriceSnapshot>;
  now: number;
  result: EvaluationResult;
  canSendFirebase: boolean;
  externalCache: ExternalDeliveryCache;
  lastPrices: Record<string, number>;
  previousPrices: Record<string, number>;
  alertState: Record<string, PushAlertState>;
  alertSignatures: Record<string, string>;
  authoritativeAlertSignatures?: Record<string, string>;
  removedAlertState: Record<
    string,
    { signature: string; eventId?: string; cursor: number }
  >;
}

interface TriggerCommitParams {
  context: DeviceEvaluationContext;
  alert: ServerPushAlert;
  candidate: PendingPushAlertTrigger;
  signature: string;
  baseState: PushAlertState | undefined;
  cursorState: PushAlertState;
  debugEntry: AlertEvaluationDebug;
}

function pendingDeliveryFor(
  eventId: string,
  context: DeviceEvaluationContext,
  alert: ServerPushAlert,
  candidate: PendingPushAlertTrigger,
): PendingPushAlertDelivery | undefined {
  return createPendingPushAlertDelivery(
    eventId,
    context.device,
    alert,
    candidate,
  );
}

async function commitTrigger(params: TriggerCommitParams): Promise<void> {
  const {
    context,
    alert,
    candidate,
    signature,
    baseState,
    cursorState,
    debugEntry,
  } = params;
  const attempt = await persistBeforeNotification(
    () =>
      acknowledgeCanonicalAlertTrigger(
        context.deliveryToken,
        alert,
        candidate,
      ),
    (canonical) => {
      const delivery = pendingDeliveryFor(
        canonical.eventId,
        context,
        alert,
        candidate,
      );
      return delivery
        ? deliverTriggerNotifications({
            device: context.device,
            alert,
            delivery,
            canSendFirebase: context.canSendFirebase,
            debugEntry,
            result: context.result,
            externalCache: context.externalCache,
          })
        : Promise.resolve(undefined);
    },
  );
  if (!attempt.committed) {
    context.result.skipped += 1;
    context.result.errors.push(
      `${alert.symbol}/${alert.id}: ${attempt.persistenceError}`,
    );
    context.alertState[alert.id] = attempt.retryable
      ? { ...baseState, signature, pendingTrigger: candidate }
      : {
          ...baseState,
          signature,
          pendingTrigger: undefined,
          canonicalRejectedAt: context.now,
          canonicalRejectedReason: attempt.persistenceError,
        };
    return;
  }
  if (!attempt.canonical.alreadyTriggered) context.result.triggered += 1;
  if (attempt.notificationError) {
    context.result.errors.push(
      `${alert.symbol}/${alert.id}: ${attempt.notificationError}`,
    );
  }
  const pendingDelivery = attempt.notificationError
    ? pendingDeliveryFor(
        attempt.canonical.eventId,
        context,
        alert,
        candidate,
      )
    : attempt.notification;
  context.alertState[alert.id] = committedAlertState(
    cursorState,
    signature,
    alert,
    candidate,
    pendingDelivery,
  );
}

async function recoverPendingTrigger(
  context: DeviceEvaluationContext,
  alert: ServerPushAlert,
  state: PushAlertState,
  signature: string,
): Promise<void> {
  const pendingTrigger = state.pendingTrigger!;
  const debugEntry: AlertEvaluationDebug = {
    token: context.device.token.slice(-8),
    alertId: alert.id,
    symbol: alert.symbol,
    condition: alert.condition,
    target: pendingTrigger.targetPrice,
    current: pendingTrigger.triggerPrice,
    met: true,
    blocked: "pending canonical persistence",
  };
  context.result.debug?.push(debugEntry);
  await commitTrigger({
    context,
    alert,
    candidate: pendingTrigger,
    signature,
    baseState: state,
    cursorState: state,
    debugEntry,
  });
}

async function recoverPendingDelivery(
  context: DeviceEvaluationContext,
  alert: ServerPushAlert,
  state: PushAlertState,
  signature: string,
): Promise<void> {
  const pendingDelivery = state.pendingDelivery!;
  const debugEntry: AlertEvaluationDebug = {
    token: context.device.token.slice(-8),
    alertId: alert.id,
    symbol: alert.symbol,
    condition: alert.condition,
    target: pendingDelivery.candidate.targetPrice,
    current: pendingDelivery.candidate.triggerPrice,
    met: true,
    blocked: "pending notification delivery",
  };
  context.result.debug?.push(debugEntry);
  const remaining = await deliverTriggerNotifications({
    device: context.device,
    // Use the immutable snapshot captured at canonical commit. The active
    // browser definition may have been edited since then.
    alert: pendingDelivery.alert,
    delivery: pendingDelivery,
    canSendFirebase: context.canSendFirebase,
    debugEntry,
    result: context.result,
    externalCache: context.externalCache,
  });
  if (!remaining) {
    context.removedAlertState[alert.id] = {
      signature: state.signature,
      eventId: pendingDelivery.eventId,
      cursor: pushAlertStateCursor(state),
    };
  }
  if (!remaining && !context.snapshot.activeAlertIds.has(alert.id)) {
    delete context.alertState[alert.id];
  } else if (!remaining && state.signature !== signature) {
    context.alertState[alert.id] = { signature };
  } else {
    context.alertState[alert.id] = { ...state, pendingDelivery: remaining };
  }
  if (remaining) context.result.skipped += 1;
}

async function applyLiveEvaluation(params: {
  context: DeviceEvaluationContext;
  alert: ServerPushAlert;
  signature: string;
  evaluation: PriceEvaluationResult;
  debugEntry: AlertEvaluationDebug;
}): Promise<void> {
  const { context, alert, signature, evaluation, debugEntry } = params;
  context.result.debug?.push(debugEntry);
  if (evaluation.expired) context.result.expired += 1;
  if (evaluation.candidate) {
    await commitTrigger({
      context,
      alert,
      candidate: evaluation.candidate,
      signature,
      baseState: evaluation.cursorState,
      cursorState: evaluation.cursorState,
      debugEntry,
    });
  } else {
    context.alertState[alert.id] = evaluation.finalState;
  }
  context.lastPrices[alert.symbol] = evaluation.acceptedCurrent;
}

async function processAlert(
  context: DeviceEvaluationContext,
  alert: ServerPushAlert,
): Promise<void> {
  context.result.alerts += 1;
  const { signature, state } = shouldEvaluate(context.device, alert);
  context.alertSignatures[alert.id] = signature;
  if (
    context.snapshot.authoritativeIds?.has(alert.id) &&
    context.authoritativeAlertSignatures
  ) {
    context.authoritativeAlertSignatures[alert.id] = signature;
  }
  if (
    alert.expiresAt !== undefined &&
    alert.expiresAt !== null &&
    alert.expiresAt <= context.now &&
    state?.pendingTrigger === undefined &&
    state?.pendingDelivery === undefined
  ) {
    context.result.expired += 1;
    context.alertState[alert.id] = {
      ...(state ?? { signature }),
      signature,
      expiredAt: alert.expiresAt,
    };
    return;
  }
  if (
    state?.signature === signature &&
    state.canonicalRejectedAt !== undefined
  ) {
    context.result.skipped += 1;
    context.result.debug?.push({
      token: context.device.token.slice(-8),
      alertId: alert.id,
      symbol: alert.symbol,
      condition: alert.condition,
      target: alert.price,
      skipped: state.canonicalRejectedReason ?? "canonical trigger rejected",
    });
    return;
  }
  if (state?.pendingTrigger) {
    await recoverPendingTrigger(context, alert, state, signature);
    return;
  }
  if (state?.pendingDelivery) {
    await recoverPendingDelivery(context, alert, state, signature);
    return;
  }
  const price = context.prices[alert.symbol];
  if (!price) {
    context.result.skipped += 1;
    context.result.debug?.push({
      token: context.device.token.slice(-8),
      alertId: alert.id,
      symbol: alert.symbol,
      condition: alert.condition,
      target: alert.price,
      skipped: "price unavailable",
    });
    return;
  }
  const { evaluation, debugEntry } = evaluatePrice({
    device: context.device,
    alert,
    price,
    state,
    signature,
    previousPrice: context.previousPrices[alert.symbol],
    now: context.now,
  });
  await applyLiveEvaluation({
    context,
    alert,
    signature,
    evaluation,
    debugEntry,
  });
}

export async function evaluatePushDevice(params: {
  device: PushDeviceRecord;
  snapshot: DeviceEvaluationSnapshot;
  prices: Record<string, PriceSnapshot>;
  now: number;
  result: EvaluationResult;
  canSendFirebase: boolean;
  externalCache: ExternalDeliveryCache;
}): Promise<void> {
  const { device, snapshot, prices, now, result } = params;
  if (
    (!device.settingsPush &&
      !device.settingsTelegram &&
      !device.settingsDiscord &&
      !snapshot.retainedForDelivery) ||
    snapshot.alerts.length === 0
  ) {
    return;
  }
  const deliveryToken = device.deliveryToken;
  if (!deliveryToken) {
    result.skipped += snapshot.alerts.length;
    result.errors.push(
      `${device.token.slice(-8)}: closed-browser alerts skipped because the signed delivery token is missing.`,
    );
    return;
  }
  const lastPrices = { ...device.lastPrices };
  const previousPrices = { ...device.lastPrices };
  const alertState = { ...device.alertState };
  const alertSignatures: Record<string, string> = {};
  const authoritativeAlertSignatures: Record<string, string> | undefined =
    snapshot.authoritativeIds ? {} : undefined;
  const removedAlertState: DeviceEvaluationContext["removedAlertState"] = {};
  const context: DeviceEvaluationContext = {
    device,
    deliveryToken,
    snapshot,
    prices,
    now,
    result,
    canSendFirebase: params.canSendFirebase,
    externalCache: params.externalCache,
    lastPrices,
    previousPrices,
    alertState,
    alertSignatures,
    authoritativeAlertSignatures,
    removedAlertState,
  };
  for (const alert of snapshot.alerts) await processAlert(context, alert);
  await updatePushDevice(device, {
    lastPrices,
    alertState,
    alertSignatures,
    authoritativeAlertSignatures,
    removedAlertState,
  });
}
