import { atom, getDefaultStore, type Getter } from "jotai";
import { localStore } from "@/services/storage";
import { backendSessionAtom } from "@/store/authStore";
import { reportFrontendError } from "@/services/feedback/errorReporter";
import { isApiError } from "@/services/api/errors";
import { clearAlertHistory as clearRemoteAlertHistory } from "@/services/api/resources/alertsApi";
import { patchSettings } from "@/services/api/resources/settingsApi";
import { STORAGE_KEY, type Alert, type PersistShape } from "./alertModel";
import {
  alertsAtom,
  expiredAlertsAtom,
  historyAtom,
  settingsAtom,
  triggeredAlertsAtom,
} from "./alertState";

/**
 * Alert persistence and backend-sync plumbing.
 *
 * Split out of `alertStore.ts` (step 2 of 3): the queues, the sync gate and the
 * error report path all read the base atoms, so they sit above `alertState.ts`
 * and below the action atoms. Nothing here imports the store itself, which keeps
 * the dependency arrow one-directional.
 */
/** Incremented on every mutation so external subscribers (e.g. AlertOverlay canvas) can react. */
export const alertTickAtom = atom<number>(0);


// ── Persistence helper ───────────────────────────────────────────────────────

export function persist() {
  const store = getDefaultStore();
  const shape: PersistShape = {
    alerts: store.get(alertsAtom),
    triggeredAlerts: store.get(triggeredAlertsAtom),
    expiredAlerts: store.get(expiredAlertsAtom),
    history: store.get(historyAtom),
    settings: store.get(settingsAtom),
  };
  localStore.set(STORAGE_KEY, shape);
  // Bump tick so external subscribers (AlertOverlay canvas) re-render.
  store.set(alertTickAtom, store.get(alertTickAtom) + 1);
}

export const alertSyncQueues = new Map<string, Promise<void>>();
let historySyncQueue: Promise<void> = Promise.resolve();
let settingsSyncQueue: Promise<void> = Promise.resolve();

function syncEnabled(get: Getter): boolean {
  return get(backendSessionAtom);
}

function reportSyncError(action: string, error: unknown): void {
  reportFrontendError(error, {
    title: "Alert sync failed",
    logPrefix: `Alert sync failed (${action})`,
  });
}

type AlertSyncOutcome<T> =
  | { ok: true; value: T }
  | { ok: false; error: unknown };

export function queueAlertSync<T>(
  get: Getter,
  alertID: string,
  action: string,
  request: () => Promise<T>,
): Promise<AlertSyncOutcome<T>> {
  if (!syncEnabled(get)) {
    return Promise.resolve({ ok: true, value: undefined as T });
  }
  const previous = alertSyncQueues.get(alertID) ?? Promise.resolve();
  const outcome: Promise<AlertSyncOutcome<T>> = previous
    .catch(() => undefined)
    .then(request)
    .then((value) => ({ ok: true as const, value }))
    .catch((error) => {
      reportSyncError(action, error);
      return { ok: false as const, error };
    });
  let tracked: Promise<void>;
  tracked = outcome
    .then(() => undefined)
    .finally(() => {
      if (alertSyncQueues.get(alertID) === tracked) {
        alertSyncQueues.delete(alertID);
      }
    });
  alertSyncQueues.set(alertID, tracked);
  return outcome;
}

export function isRetryableTriggerError(error: unknown): boolean {
  if (!isApiError(error)) return true;
  return (
    error.status === 408 ||
    error.status === 425 ||
    error.status === 429 ||
    error.status >= 500
  );
}

export function queueHistoryClear(get: Getter): void {
  if (!syncEnabled(get)) return;
  const pendingAlertMutations = [...alertSyncQueues.values()];
  historySyncQueue = Promise.allSettled([
    historySyncQueue,
    ...pendingAlertMutations,
  ])
    .then(clearRemoteAlertHistory)
    .catch((error) => reportSyncError("clear history", error));
}

export function queueSettingsSync(get: Getter): void {
  if (!syncEnabled(get)) return;
  const notifications = { ...get(settingsAtom) };
  settingsSyncQueue = settingsSyncQueue
    .catch(() => undefined)
    .then(() => patchSettings({ notifications }))
    .then(() => undefined)
    .catch((error) => reportSyncError("notification settings", error));
}

