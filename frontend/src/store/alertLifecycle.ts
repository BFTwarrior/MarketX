import { atom } from "jotai";
import { uid } from "@/utils/id";
import {
  backendAlertEventToLocal,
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

    // The alert can be edited or deleted while the canonical request is in
    // flight. Apply the local lifecycle only if the same arming revision is
    // still active; the queued mutation order will reconcile later edits.
    const currentAlert = get(alertsAtom).find((item) => item.id === id);
    const fired: Alert = {
      ...alert,
      status: "triggered",
      triggeredAt: canonicalTime,
      triggerPrice: canonicalTriggerPrice,
      evaluatedTargetPrice: canonicalTargetPrice,
      triggerEvidence: canonicalEvidence,
    };
    if (
      !currentAlert ||
      !currentAlert.enabled ||
      currentAlert.status !== "active" ||
      currentAlert.armingRevision !== alert.armingRevision
    ) {
      if (canonicalResponse?.alreadyTriggered) {
        return { status: "discarded" };
      }
      // The canonical event committed before a queued local edit/delete. The
      // newer local mutation must win, but this immutable fired snapshot still
      // owns one best-effort notification attempt for the accepted crossing.
      return { status: "committed", value: fired };
    }

    if (canonicalResponse?.alreadyTriggered) {
      // Another evaluator already committed this event (usually the closed
      // browser worker). Converge local state without sending a second browser
      // notification and without surfacing a false "400" sync error.
      const canonicalHistory = canonicalEvent
        ? backendAlertEventToLocal(canonicalEvent)
        : undefined;
      if (
        canonicalHistory &&
        !get(historyAtom).some((entry) => entry.id === canonicalHistory.id)
      ) {
        set(historyAtom, [canonicalHistory, ...get(historyAtom)].slice(0, MAX_HISTORY));
      }
      const currentFired: Alert = {
        ...currentAlert,
        status: currentAlert.recurring ? "active" : "triggered",
        triggeredAt: canonicalTime,
        triggerPrice: canonicalTriggerPrice,
        evaluatedTargetPrice: canonicalTargetPrice,
        triggerEvidence: canonicalEvidence,
      };
      if (currentAlert.recurring) {
        set(
          alertsAtom,
          get(alertsAtom).map((item) => (item.id === id ? currentFired : item)),
        );
      } else {
        set(alertsAtom, get(alertsAtom).filter((item) => item.id !== id));
        set(
          triggeredAlertsAtom,
          [currentFired, ...get(triggeredAlertsAtom).filter((item) => item.id !== id)]
            .slice(0, MAX_TRIGGERED),
        );
      }
      persist();
      return { status: "discarded" };
    }

    const currentFired: Alert = {
      ...currentAlert,
      status: "triggered",
      triggeredAt: canonicalTime,
      triggerPrice: canonicalTriggerPrice,
      evaluatedTargetPrice: canonicalTargetPrice,
      triggerEvidence: canonicalEvidence,
    };
    const entry: AlertHistoryEntry = {
      id: canonicalEvent?.id ?? uid("alh"),
      alertId: alert.id,
      symbol: alert.symbol,
      condition: alert.condition,
      targetPrice: canonicalTargetPrice,
      triggerPrice: canonicalTriggerPrice,
      triggerTime: canonicalTime,
      evidence: canonicalEvidence,
    };

    if (!get(historyAtom).some((item) => item.id === entry.id)) {
      set(historyAtom, [entry, ...get(historyAtom)].slice(0, MAX_HISTORY));
    }

    if (currentAlert.recurring) {
      // Stay armed; just stamp the last trigger time (engine re-arm gate).
      set(
        alertsAtom,
        get(alertsAtom).map((a) =>
          a.id === id
            ? {
                ...a,
                triggeredAt: canonicalTime,
                triggerPrice: canonicalTriggerPrice,
                evaluatedTargetPrice: canonicalTargetPrice,
                triggerEvidence: canonicalEvidence,
              }
            : a,
        ),
      );
    } else {
      // One-time: move active → triggered.
      set(
        alertsAtom,
        get(alertsAtom).filter((a) => a.id !== id),
      );
      set(
        triggeredAlertsAtom,
        [currentFired, ...get(triggeredAlertsAtom)].slice(0, MAX_TRIGGERED),
      );
    }
    persist();
    return {
      status: "committed",
      value: fired,
    };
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
