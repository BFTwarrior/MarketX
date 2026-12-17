import { previousPriceForRevision } from "@/services/alertConditions";
import { orderedTechnicalPricePoints, type TechnicalPricePoint } from "@/services/dynamicAlertTargets";
import type { ServerPushAlert } from "@/types/pushAlerts";
import {
  RECURRING_REARM_MS,
  type PriceSnapshot,
  type PushAlertState,
} from "./pushAlertEvaluationModel";

export interface AlertReplay {
  ticks: TechnicalPricePoint[];
  finalTick: TechnicalPricePoint | undefined;
  acceptedCurrent: number;
  lastMarketTimestamp: number | undefined;
  since: number;
  previous: number | undefined;
  previousPoint: { price: number; timestamp: number } | undefined;
  oneTimeFired: boolean | undefined;
  rearmBlocked: boolean;
}

export function prepareAlertReplay(params: {
  alert: ServerPushAlert;
  price: PriceSnapshot;
  state: PushAlertState | undefined;
  signature: string;
  previousPrice: number | undefined;
  now: number;
}): AlertReplay {
  const { alert, price, state, signature, previousPrice, now } = params;
  const sameAlertState = state?.signature === signature;
  const since =
    sameAlertState && state?.lastEvaluatedAt !== undefined
      ? state.lastEvaluatedAt
      : alert.updatedAt;
  const previous = previousPriceForRevision(
    signature,
    state?.signature,
    previousPrice,
  );
  const previousPoint =
    previous === undefined || state?.lastMarketTimestamp === undefined
      ? undefined
      : { price: previous, timestamp: state.lastMarketTimestamp };
  const ticks = orderedTechnicalPricePoints(
    state?.lastMarketTimestamp,
    price.ticks.filter((tick) => tick.receivedAt > since),
  );
  const finalTick = ticks[ticks.length - 1];
  return {
    ticks,
    finalTick,
    acceptedCurrent: finalTick?.price ?? previousPrice ?? price.current,
    lastMarketTimestamp:
      finalTick?.timestamp ?? state?.lastMarketTimestamp,
    since,
    previous,
    previousPoint,
    oneTimeFired: state?.oneTimeFired && !alert.recurring,
    rearmBlocked:
      alert.recurring &&
      state?.lastTriggeredAt !== undefined &&
      now - state.lastTriggeredAt < RECURRING_REARM_MS,
  };
}

export function buildCursorState(params: {
  signature: string;
  state: PushAlertState | undefined;
  evaluatedThrough: number;
  lastMarketTimestamp: number | undefined;
  expiredAt: number | undefined;
}): PushAlertState {
  return {
    signature: params.signature,
    lastTriggeredAt: params.state?.lastTriggeredAt,
    lastEvaluatedAt: params.evaluatedThrough,
    triggerPrice: params.state?.triggerPrice,
    targetPrice: params.state?.targetPrice,
    lastMarketTimestamp: params.lastMarketTimestamp,
    oneTimeFired: params.state?.oneTimeFired,
    triggerEvidence: params.state?.triggerEvidence,
    expiredAt: params.expiredAt,
  };
}
