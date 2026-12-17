import type {
  PendingPushAlertTrigger,
  PushDeviceRecord,
  ServerPushAlert,
} from "@/types/pushAlerts";
import type { TechnicalAlertEvidence } from "@/types/technicalAlerts";
import {
  findPriceConditionMatch,
} from "@/services/alertConditions";
import {
  findTechnicalAlertTrigger,
  targetAt,
} from "@/services/dynamicAlertTargets";
import {
  epochMillis,
  epochSeconds,
  type AlertEvaluationDebug,
  type PriceSnapshot,
  type PushAlertState,
} from "./pushAlertEvaluationModel";
import {
  buildCursorState,
  prepareAlertReplay,
} from "./pushAlertEvaluationEvidence";

interface PriceEvaluationInput {
  device: PushDeviceRecord;
  alert: ServerPushAlert;
  price: PriceSnapshot;
  state: PushAlertState | undefined;
  signature: string;
  previousPrice: number | undefined;
  now: number;
}

export interface PriceEvaluationResult {
  candidate?: PendingPushAlertTrigger;
  cursorState: PushAlertState;
  finalState: PushAlertState;
  acceptedCurrent: number;
  expired: boolean;
}

function buildTriggerEvidence(
  matchedTechnical: ReturnType<typeof findTechnicalAlertTrigger>,
  matchedLegacy: ReturnType<typeof findPriceConditionMatch>,
): TechnicalAlertEvidence | undefined {
  const matchedTick = matchedTechnical?.point ?? matchedLegacy?.point;
  if (!matchedTick) return undefined;
  return (
    matchedTechnical?.evidence ?? {
      ...(matchedLegacy?.previous &&
      Number.isFinite(matchedLegacy.previous.timestamp)
        ? {
            previous: {
              price: matchedLegacy.previous.price,
              timestamp: epochSeconds(matchedLegacy.previous.timestamp),
            },
          }
        : {}),
      current: {
        price: matchedTick.price,
        timestamp: epochSeconds(matchedTick.timestamp),
      },
    }
  );
}

function buildEvidenceDebug(params: {
  device: PushDeviceRecord;
  alert: ServerPushAlert;
  previous: number | undefined;
  acceptedCurrent: number;
  since: number;
  replayTickCount: number;
  met: boolean;
  oneTimeFired: boolean | undefined;
  alreadyExpired: boolean;
  rearmBlocked: boolean;
}): AlertEvaluationDebug {
  return {
    token: params.device.token.slice(-8),
    alertId: params.alert.id,
    symbol: params.alert.symbol,
    condition: params.alert.condition,
    target: params.alert.price,
    prev: params.previous,
    current: params.acceptedCurrent,
    since: params.since,
    candles: params.replayTickCount,
    met: params.met,
    blocked: params.oneTimeFired
      ? "one-time fired"
      : params.alreadyExpired
        ? "expired"
        : params.rearmBlocked
          ? "recurring rearm"
          : undefined,
  };
}

export function evaluatePrice(input: PriceEvaluationInput): {
  evaluation: PriceEvaluationResult;
  debugEntry: AlertEvaluationDebug;
} {
  const { device, alert, price, state, signature, previousPrice, now } = input;
  const replay = prepareAlertReplay({
    alert,
    price,
    state,
    signature,
    previousPrice,
    now,
  });
  const matchedTechnical = alert.technicalTarget
    ? findTechnicalAlertTrigger(
        alert.condition,
        alert.technicalTarget,
        replay.previousPoint,
        replay.ticks,
      )
    : undefined;
  const matchedLegacy = alert.technicalTarget
    ? undefined
    : findPriceConditionMatch(
        alert.condition,
        alert.price,
        replay.previousPoint,
        replay.ticks,
      );
  const matchedTick = matchedTechnical?.point ?? matchedLegacy?.point;
  const triggerEvidence = buildTriggerEvidence(
    matchedTechnical,
    matchedLegacy,
  );
  const finalTarget =
    alert.technicalTarget && replay.finalTick
      ? targetAt(alert.technicalTarget, replay.finalTick.timestamp)
      : undefined;
  const expiredAt =
    finalTarget &&
    !finalTarget.active &&
    finalTarget.reason === "expired"
      ? epochMillis(replay.finalTick!.timestamp)
      : state?.expiredAt;
  const alreadyExpired = state?.expiredAt !== undefined;
  const cursorState = buildCursorState({
    signature,
    state,
    evaluatedThrough: price.receivedThrough,
    lastMarketTimestamp: replay.lastMarketTimestamp,
    expiredAt,
  });
  const debugEntry = buildEvidenceDebug({
    device,
    alert,
    previous: replay.previous,
    acceptedCurrent: replay.acceptedCurrent,
    since: replay.since,
    replayTickCount: replay.ticks.length,
    met: matchedTick !== undefined,
    oneTimeFired: replay.oneTimeFired,
    alreadyExpired,
    rearmBlocked: replay.rearmBlocked,
  });
  const candidate =
    !replay.oneTimeFired &&
    !alreadyExpired &&
    !replay.rearmBlocked &&
    matchedTick &&
    triggerEvidence
      ? {
          triggerPrice: matchedTick.price,
          targetPrice: matchedTechnical?.targetPrice ?? alert.price,
          triggeredAt: epochMillis(matchedTick.timestamp),
          triggerEvidence,
        }
      : undefined;
  return {
    debugEntry,
    evaluation: {
      candidate,
      cursorState,
      finalState: cursorState,
      acceptedCurrent: replay.acceptedCurrent,
      expired: !alreadyExpired && expiredAt !== undefined,
    },
  };
}
