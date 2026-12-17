import { atom, type Getter, type Setter } from "jotai";
import { uid } from "@/utils/id";
import {
  backendAlertEventToLocal,
  type BackendTriggerResponse,
  localAlertToPatch,
  patchAlert as patchRemoteAlert,
  triggerAlert as triggerRemoteAlert,
} from "@/services/api/resources/alertsApi";
import { isTriggerPriceValid } from "@/services/alertConditions";
import { sanitizeTechnicalAlertEvidence } from "@/services/dynamicAlertTargets";
import type { BrowserAlertTriggerAttempt } from "@/services/notifications/browserAlertTriggerQueue";
import type { TechnicalAlertEvidence } from "@/types/technicalAlerts";
import {
  MAX_HISTORY,
  MAX_TRIGGERED,
  epochMillis,
  type Alert,
  type AlertHistoryEntry,
} from "./alertModel";
import { isRetryableTriggerError, persist, queueAlertSync } from "./alertPersistence";
import { alertsAtom, expiredAlertsAtom, historyAtom, triggeredAlertsAtom } from "./alertState";
import type { AlertExpireReason } from "./alertStoreTypes";


type TriggerSnapshot = Alert & {
  triggeredAt: number;
  triggerPrice: number;
  evaluatedTargetPrice: number;
};

/** Apply an accepted crossing only to the revision that generated it. */
function commitTrigger(
  get: Getter,
  set: Setter,
  fired: TriggerSnapshot,
  response: BackendTriggerResponse | undefined,
): BrowserAlertTriggerAttempt<Alert> {
  const { id, triggeredAt, triggerPrice, evaluatedTargetPrice, triggerEvidence } = fired;
  const current = get(alertsAtom).find(item => item.id === id);
  const duplicate = Boolean(response?.alreadyTriggered);
  const result = duplicate
    ? { status: "discarded" as const }
    : { status: "committed" as const, value: fired };
  // An accepted crossing may still notify, but it cannot override a concurrent edit.
  if (!current?.enabled || current.status !== "active" || current.armingRevision !== fired.armingRevision) {
    return result;
  }

  const event = response?.event;
  const entry: AlertHistoryEntry | undefined = duplicate
    ? (event ? backendAlertEventToLocal(event) : undefined)
    : {
        id: event?.id ?? uid("alh"),
        alertId: id,
        symbol: fired.symbol,
        condition: fired.condition,
        targetPrice: evaluatedTargetPrice,
        triggerPrice,
        triggerTime: triggeredAt,
        evidence: triggerEvidence,
      };
  if (entry && !get(historyAtom).some(item => item.id === entry.id)) {
    set(historyAtom, [entry, ...get(historyAtom)].slice(0, MAX_HISTORY));
  }

  const updated: Alert = {
    ...current,
    status: current.recurring ? "active" : "triggered",
    triggeredAt, triggerPrice, evaluatedTargetPrice, triggerEvidence,
  };
  if (current.recurring) {
    set(alertsAtom, get(alertsAtom).map(item => item.id === id ? updated : item));
  } else {
    set(alertsAtom, get(alertsAtom).filter(item => item.id !== id));
    const previous = get(triggeredAlertsAtom);
    const retained = duplicate ? previous.filter(item => item.id !== id) : previous;
    set(triggeredAlertsAtom, [updated, ...retained].slice(0, MAX_TRIGGERED));
  }
  persist();
  return result;
}

export const triggerAlertAtom = atom(
  null,
  async (
    get,
    set,
    id: string,
    triggerPrice: number,
    triggeredAtMs?: number,
    targetPrice?: number,
    evidence?: TechnicalAlertEvidence,
  ): Promise<BrowserAlertTriggerAttempt<Alert>> => {
    const alert = get(alertsAtom).find((a) => a.id === id);
    if (!alert || !alert.enabled || alert.status !== "active") {
      return { status: "discarded" };
    }
    const safeEvidence =
      evidence === undefined
        ? undefined
        : sanitizeTechnicalAlertEvidence(evidence);
    if (evidence !== undefined && !safeEvidence) {
      // Do not turn a partially migrated/invalid local cache into a canonical
      // 400. Wait for the next real market observation instead.
      return { status: "discarded" };
    }
    const evaluatedTarget = targetPrice ?? alert.price;
    const validDynamicChannel =
      alert.technicalTarget?.kind === "dynamic-channel" &&
      Number.isFinite(evaluatedTarget) &&
      evaluatedTarget > 0 &&
      Number.isFinite(triggerPrice) &&
      triggerPrice > 0;
    if (!validDynamicChannel && !isTriggerPriceValid(alert.condition, evaluatedTarget, triggerPrice)) {
      return { status: "discarded" };
    }
    const persisted = await queueAlertSync(get, id, "trigger", () =>
      triggerRemoteAlert(
        id,
        triggerPrice,
        evaluatedTarget,
        safeEvidence,
        alert.armingRevision,
      ),
    );
    if (!persisted.ok) {
      return {
        status: isRetryableTriggerError(persisted.error)
          ? "retryable"
          : "discarded",
      };
    }

    const canonicalResponse = persisted.value;
    const canonicalEvent = canonicalResponse?.event;
    const canonicalTriggerPrice =
      canonicalEvent?.triggerPrice ?? triggerPrice;
    const canonicalTargetPrice =
      canonicalEvent?.targetPrice ?? evaluatedTarget;
    const canonicalEvidence =
      sanitizeTechnicalAlertEvidence(canonicalEvent?.evidence) ?? safeEvidence;
    const parsedCanonicalTime = canonicalEvent?.triggeredAt
      ? Date.parse(canonicalEvent.triggeredAt) / 1000
      : Number.NaN;
    const fallbackTriggeredAtMs =
      epochMillis(triggeredAtMs) ??
      epochMillis(safeEvidence?.current.timestamp) ??
      Date.now();
    const canonicalTime = Number.isFinite(parsedCanonicalTime)
      ? parsedCanonicalTime
      : fallbackTriggeredAtMs / 1000;

    const fired: TriggerSnapshot = {
      ...alert,
      status: "triggered",
      triggeredAt: canonicalTime,
      triggerPrice: canonicalTriggerPrice,
      evaluatedTargetPrice: canonicalTargetPrice,
      triggerEvidence: canonicalEvidence,
    };
    return commitTrigger(get, set, fired, canonicalResponse);
  },
);

export const expireAlertAtom = atom(
  null,
  (
    get,
    set,
    id: string,
    expiredAtMs?: number,
    reason: AlertExpireReason = "technical-target",
  ): Alert | undefined => {
    const alert = get(alertsAtom).find((item) => item.id === id);
    if (!alert || alert.status !== "active") return undefined;
    // Geometry-domain expiry only applies to alerts that actually carry an
    // immutable technical target. A scheduled expiry applies to every alert.
    if (reason === "technical-target" && !alert.technicalTarget) return undefined;
    const expired: Alert = {
      ...alert,
      status: "expired",
      expiredAt: (expiredAtMs ?? Date.now()) / 1000,
      updatedAt: Date.now() / 1000,
    };
    set(alertsAtom, get(alertsAtom).filter((item) => item.id !== id));
    set(expiredAlertsAtom, [expired, ...get(expiredAlertsAtom).filter((item) => item.id !== id)]);
    persist();
    queueAlertSync(get, id, "expire", () =>
      patchRemoteAlert(id, {
        status: "expired",
        armingRevision: alert.armingRevision,
      }),
    );
    return expired;
  },
);

export const resetAlertAtom = atom(null, (get, set, id: string) => {
  const fired =
    get(triggeredAlertsAtom).find((a) => a.id === id) ??
    get(expiredAlertsAtom).find((a) => a.id === id);
  if (!fired) return;
  const rearmed: Alert = {
    ...fired,
    status: "active",
    updatedAt: Date.now() / 1000,
    armingRevision: (fired.armingRevision ?? fired.updatedAt) + 1,
    triggeredAt: undefined,
    expiredAt: undefined,
    triggerPrice: undefined,
    evaluatedTargetPrice: undefined,
    triggerEvidence: undefined,
  };
  set(
    triggeredAlertsAtom,
    get(triggeredAlertsAtom).filter((a) => a.id !== id),
  );
  set(expiredAlertsAtom, get(expiredAlertsAtom).filter((a) => a.id !== id));
  set(alertsAtom, [rearmed, ...get(alertsAtom)]);
  persist();
  queueAlertSync(get, id, "re-arm", () =>
    patchRemoteAlert(id, { ...localAlertToPatch(rearmed), status: "active" }),
  );
});
