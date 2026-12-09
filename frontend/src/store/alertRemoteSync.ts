import { atom } from "jotai";
import { localStore } from "@/services/storage";
import { reportFrontendError } from "@/services/feedback/errorReporter";
import {
  backendAlertEventToLocal,
  backendAlertToLocal,
  createAlert as createRemoteAlert,
  localAlertToCreate,
  patchAlert as patchRemoteAlert,
  triggerAlert as triggerRemoteAlert,
  type BackendAlertSnapshot,
} from "@/services/api/resources/alertsApi";
import { sanitizeTechnicalAlertEvidence } from "@/services/dynamicAlertTargets";
import { alertChartOwnersAtom } from "./replayLayoutStore";
import {
  DEFAULT_SETTINGS,
  STORAGE_KEY,
  type Alert,
  type AlertSettings,
} from "./alertModel";
import {
  alertsAtom,
  editingAlertIdAtom,
  expiredAlertsAtom,
  historyAtom,
  selectedAlertIdAtom,
  settingsAtom,
  triggeredAlertsAtom,
} from "./alertState";
import {
  alertSyncQueues,
  alertTickAtom,
  persist,
  queueAlertSync,
} from "./alertPersistence";

/**
 * Alert remote-sync atoms (step 3 of 3 on `alertStore.ts`).
 *
 * These mirror the backend: push notification settings, merge a backend alert
 * snapshot over local state, and reset to defaults. They read the base atoms
 * (`alertState.ts`) and the persistence layer (`alertPersistence.ts`) but never
 * the store's action atoms, so the dependency arrow stays one-directional.
 */
function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export const applyRemoteNotificationSettingsAtom = atom(
  null,
  (get, set, payload: unknown) => {
    if (!isObject(payload)) return;

    const settings: AlertSettings = { ...get(settingsAtom) };
    for (const key of Object.keys(DEFAULT_SETTINGS) as Array<keyof AlertSettings>) {
      if (typeof payload[key] === "boolean") settings[key] = payload[key];
    }
    set(settingsAtom, settings);
    persist();
  },
);

export const applyRemoteAlertsAtom = atom(
  null,
  (get, set, snapshot: BackendAlertSnapshot) => {
    const localAlerts = get(alertsAtom);
    const localTriggered = get(triggeredAlertsAtom);
    const localExpired = get(expiredAlertsAtom);
    const localHistory = get(historyAtom);
    const remoteEmpty =
      snapshot.alerts.length === 0 &&
      snapshot.triggeredAlerts.length === 0 &&
      (snapshot.expiredAlerts?.length ?? 0) === 0 &&
      snapshot.history.length === 0;

    // First guest-session migration: preserve the existing browser workspace
    // and idempotently upload it instead of letting an empty server snapshot
    // erase alerts created before Phase 10 persistence existed.
    if (
      remoteEmpty &&
      (localAlerts.length > 0 ||
        localTriggered.length > 0 ||
        localExpired.length > 0 ||
        localHistory.length > 0)
    ) {
      // The backend initializes first-generation rows at revision 1. Normalize
      // pre-backend local timestamps/counters so both evaluators share the same
      // optimistic revision immediately after migration.
      const migratedActive = localAlerts.map((alert) => ({
        ...alert,
        armingRevision: 1,
      }));
      const migratedTriggered = localTriggered.map((alert) => ({
        ...alert,
        armingRevision: 1,
      }));
      const migratedExpired = localExpired.map((alert) => ({
        ...alert,
        armingRevision: 1,
      }));
      set(alertsAtom, migratedActive);
      set(triggeredAlertsAtom, migratedTriggered);
      set(expiredAlertsAtom, migratedExpired);
      for (const alert of migratedActive) {
        queueAlertSync(get, alert.id, "migrate active", () =>
          createRemoteAlert(localAlertToCreate(alert)),
        );
      }
      for (const alert of migratedTriggered) {
        const triggerPrice = alert.triggerPrice ?? alert.price;
        const evidence = sanitizeTechnicalAlertEvidence(alert.triggerEvidence);
        const needsCrossingEvidence =
          alert.condition === "crossUp" || alert.condition === "crossDown";
        if (
          !Number.isFinite(triggerPrice) ||
          triggerPrice <= 0 ||
          (needsCrossingEvidence && !evidence)
        ) {
          // A legacy cache can contain a visually triggered row without the
          // evidence required by the canonical endpoint. Do not recreate it as
          // an active remote alert and then emit a misleading 400 on startup.
          reportFrontendError(
            new Error(`Legacy triggered alert ${alert.id} has incomplete evidence.`),
            {
              title: "Alert migration skipped",
              logPrefix: "Invalid legacy triggered alert",
              toast: false,
            },
          );
          continue;
        }
        queueAlertSync(get, alert.id, "migrate triggered create", () =>
          createRemoteAlert(localAlertToCreate(alert)),
        );
        queueAlertSync(get, alert.id, "migrate triggered event", () =>
          triggerRemoteAlert(
            alert.id,
            triggerPrice,
            alert.evaluatedTargetPrice,
            evidence,
            alert.armingRevision,
          ),
        );
      }
      for (const alert of migratedExpired) {
        queueAlertSync(get, alert.id, "migrate expired create", () =>
          createRemoteAlert(localAlertToCreate(alert)),
        );
        queueAlertSync(get, alert.id, "migrate expired status", () =>
          patchRemoteAlert(alert.id, {
            status: "expired",
            armingRevision: alert.armingRevision,
          }),
        );
      }
      persist();
      return;
    }

    set(alertsAtom, snapshot.alerts.map(backendAlertToLocal));
    set(
      triggeredAlertsAtom,
      snapshot.triggeredAlerts.map(backendAlertToLocal),
    );
    set(
      expiredAlertsAtom,
      (snapshot.expiredAlerts ?? []).map(backendAlertToLocal),
    );
    set(historyAtom, snapshot.history.map(backendAlertEventToLocal));
    set(selectedAlertIdAtom, null);
    set(editingAlertIdAtom, null);
    persist();
  },
);

// ── Write atoms: backward-compat (chart context menu) ────────────────────────

export const resetAlertsToDefaultsAtom = atom(null, (_get, set) => {
	alertSyncQueues.clear();
  set(alertsAtom, []);
  set(triggeredAlertsAtom, []);
  set(expiredAlertsAtom, []);
  set(historyAtom, []);
  set(settingsAtom, DEFAULT_SETTINGS);
  set(selectedAlertIdAtom, null);
  set(editingAlertIdAtom, null);
  set(alertChartOwnersAtom, {});
  localStore.remove(STORAGE_KEY);
  set(alertTickAtom, Date.now());
});

