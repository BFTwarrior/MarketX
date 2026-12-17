"use client";

import { atom, useAtomValue } from "jotai";
import { getDefaultStore } from "jotai";
import {
  alertsAtom, clearedAlertLogKeysAtom, editingAlertIdAtom, expiredAlertsAtom, historyAtom,
  selectedAlertIdAtom, settingsAtom, triggeredAlertsAtom,
} from "./alertState";
import { persist, queueAlertSync, queueHistoryClear, queueSettingsSync } from "./alertPersistence";
import { deleteAlert as deleteRemoteAlert, localAlertToPatch, patchAlert as patchRemoteAlert } from "@/services/api/resources/alertsApi";
import { hasAlertArmingChange } from "@/services/alertConditions";
import type { BrowserAlertTriggerAttempt } from "@/services/notifications/browserAlertTriggerQueue";
import { setAlertChartOwnerAtom } from "./replayLayoutStore";
import {
  alertLogSnapshotKey, alertChannelsFromFlags, type Alert,
  type AlertCondition, type AlertSettings,
} from "./alertModel";

import { expireAlertAtom, resetAlertAtom, triggerAlertAtom } from "./alertLifecycle";
export { expireAlertAtom, resetAlertAtom, triggerAlertAtom } from "./alertLifecycle";

// Re-exported so `import { AlertStoreInterface } from "@/store/alertStore"`
// keeps working after the interfaces moved to `alertStoreTypes.ts`.
export type {
  AlertActions,
  AlertState,
  AlertStoreInterface,
} from "./alertStoreTypes";

import type {
  AlertState,
  AlertStoreInterface,
} from "./alertStoreTypes";

export type {
  Alert,
  AlertCondition,
  AlertHistoryEntry,
  AlertSettings,
  AlertStatus,
  CreateAlertInput,
} from "./alertModel";
export {
  CONDITION_LABEL,
  CONDITION_SYMBOL,
  DEFAULT_SETTINGS,
  MAX_ALERT_NOTE_LENGTH,
  MAX_HISTORY,
  MAX_TRIGGERED,
  RECURRING_REARM_MS,
  STORAGE_KEY,
  epochMillis,
} from "./alertModel";

// ── State atoms ──────────────────────────────────────────────────────────────
export { alertTickAtom } from "./alertPersistence";
export {
  alertsAtom,
  editingAlertIdAtom,
  expiredAlertsAtom,
  historyAtom,
  selectedAlertIdAtom,
  settingsAtom,
  triggeredAlertsAtom,
} from "./alertState";
export {
  applyRemoteAlertsAtom,
  applyRemoteNotificationSettingsAtom,
  resetAlertsToDefaultsAtom,
} from "./alertRemoteSync";

import { validateAlertPatch } from "./alertPatch";
import { hydrateAtom } from "./alertHydration";
export { hydrateAtom };

import { createAlertAtom, duplicateAlertAtom } from "./alertCreation";
export { createAlertAtom, duplicateAlertAtom };

export const updateAlertAtom = atom(
  null,
  (get, set, id: string, patch: Partial<Omit<Alert, "id">>) => {
    const existing =
      get(alertsAtom).find((alert) => alert.id === id) ??
      get(triggeredAlertsAtom).find((alert) => alert.id === id) ??
      get(expiredAlertsAtom).find((alert) => alert.id === id);
    if (!existing) return;
    const safePatch = validateAlertPatch(patch);
    const rearm = hasAlertArmingChange(existing, safePatch);
    const applyPatch = (alert: Alert): Alert => {
      const merged = {
        ...alert,
        ...safePatch,
        updatedAt: Date.now() / 1000,
        armingRevision: rearm
          ? (alert.armingRevision ?? alert.updatedAt) + 1
          : alert.armingRevision,
        ...(rearm
          ? {
              status: "active" as const,
              triggeredAt: undefined,
              expiredAt: undefined,
              triggerPrice: undefined,
              evaluatedTargetPrice: undefined,
              triggerEvidence: undefined,
            }
          : {}),
      };
      return {
        ...merged,
        channels: alertChannelsFromFlags(merged),
      };
    };
    const updated = applyPatch(existing);
    if (rearm) {
      set(alertsAtom, [updated, ...get(alertsAtom).filter((a) => a.id !== id)]);
      set(triggeredAlertsAtom, get(triggeredAlertsAtom).filter((a) => a.id !== id));
      set(expiredAlertsAtom, get(expiredAlertsAtom).filter((a) => a.id !== id));
    } else {
      set(alertsAtom, get(alertsAtom).map((a) => a.id === id ? updated : a));
      set(triggeredAlertsAtom, get(triggeredAlertsAtom).map((a) => a.id === id ? updated : a));
      set(expiredAlertsAtom, get(expiredAlertsAtom).map((a) => a.id === id ? updated : a));
    }
    persist();
    const current =
      get(alertsAtom).find((alert) => alert.id === id) ??
      get(triggeredAlertsAtom).find((alert) => alert.id === id) ??
      get(expiredAlertsAtom).find((alert) => alert.id === id);
    if (current) {
      queueAlertSync(get, id, "update", () =>
        patchRemoteAlert(id, {
          ...localAlertToPatch(current),
          ...(rearm ? { status: "active" } : {}),
        }),
      );
    }
  },
);

export const deleteAlertAtom = atom(null, (get, set, id: string) => {
  set(
    alertsAtom,
    get(alertsAtom).filter((a) => a.id !== id),
  );
  set(
    triggeredAlertsAtom,
    get(triggeredAlertsAtom).filter((a) => a.id !== id),
  );
  set(expiredAlertsAtom, get(expiredAlertsAtom).filter((a) => a.id !== id));
  if (get(selectedAlertIdAtom) === id) set(selectedAlertIdAtom, null);
  if (get(editingAlertIdAtom) === id) set(editingAlertIdAtom, null);
  set(setAlertChartOwnerAtom, { alertId: id, chartId: null });
  persist();
  queueAlertSync(get, id, "delete", () => deleteRemoteAlert(id));
});

export const selectAlertAtom = atom(null, (_get, set, id: string | null) => {
  set(selectedAlertIdAtom, id);
});

export const editAlertAtom = atom(null, (_get, set, id: string | null) => {
  set(editingAlertIdAtom, id);
});

// ── Write atoms: bulk / settings ───────────────────────────────────────────────────

export const clearTriggeredAtom = atom(null, (get, set) => {
  const ids = get(triggeredAlertsAtom).map((alert) => alert.id);
  set(triggeredAlertsAtom, []);
  persist();
  for (const id of ids) {
    queueAlertSync(get, id, "clear triggered", () => deleteRemoteAlert(id));
  }
});

export const clearExpiredAtom = atom(null, (get, set) => {
  const ids = get(expiredAlertsAtom).map((alert) => alert.id);
  set(expiredAlertsAtom, []);
  persist();
  for (const id of ids) {
    queueAlertSync(get, id, "clear expired", () => deleteRemoteAlert(id));
  }
});

export const clearHistoryAtom = atom(null, (get, set) => {
  const keys = new Set(get(clearedAlertLogKeysAtom));
  for (const alert of get(triggeredAlertsAtom)) {
    keys.add(alertLogSnapshotKey("triggered", alert));
  }
  for (const alert of get(expiredAlertsAtom)) {
    keys.add(alertLogSnapshotKey("expired", alert));
  }
  for (const entry of get(historyAtom)) {
    keys.add(JSON.stringify(["history", entry.id]));
  }
  set(clearedAlertLogKeysAtom, [...keys]);
  set(historyAtom, []);
  persist();
  queueHistoryClear(get);
});

export const setSettingsAtom = atom(
  null,
  (get, set, patch: Partial<AlertSettings>) => {
    set(settingsAtom, { ...get(settingsAtom), ...patch });
    persist();
    queueSettingsSync(get);
  },
);

export const addAlertAtom = atom(
  null,
  (
    get,
    set,
    symbol: string,
    price: number,
    condition: AlertCondition = "crossUp",
  ): Alert => {
    return getDefaultStore().set(createAlertAtom, { symbol, condition, price });
  },
);

export const removeAlertAtom = atom(null, (get, set, id: string) => {
  set(deleteAlertAtom, id);
});

export const clearAlertsAtom = atom(null, (_get, set) => {
  const ids = _get(alertsAtom).map((alert) => alert.id);
  set(alertsAtom, []);
  for (const id of ids) {
    set(setAlertChartOwnerAtom, { alertId: id, chartId: null });
  }
  persist();
  for (const id of ids) {
    queueAlertSync(_get, id, "clear active", () => deleteRemoteAlert(id));
  }
});

// ── Combined interface (for compatibility hook + getState) ───────────────────


const alertStateAtom = atom<AlertState>((get) => ({
  alerts: get(alertsAtom),
  triggeredAlerts: get(triggeredAlertsAtom),
  expiredAlerts: get(expiredAlertsAtom),
  history: get(historyAtom),
  clearedLogKeys: get(clearedAlertLogKeysAtom),
  settings: get(settingsAtom),
  selectedAlertId: get(selectedAlertIdAtom),
  editingAlertId: get(editingAlertIdAtom),
}));

const alertCombinedAtom = atom<AlertStoreInterface>((get) => {
  const state = get(alertStateAtom);
  const store = getDefaultStore();
  return {
    ...state,
    createAlert: (input) => store.set(createAlertAtom, input) as Alert,
    updateAlert: (id, patch) => store.set(updateAlertAtom, id, patch),
    deleteAlert: (id) => store.set(deleteAlertAtom, id),
    duplicateAlert: (id) =>
      store.set(duplicateAlertAtom, id) as Alert | undefined,
    selectAlert: (id) => store.set(selectAlertAtom, id),
    editAlert: (id) => store.set(editAlertAtom, id),
    triggerAlert: (id, triggerPrice, targetPrice, evidence) =>
      store.set(
        triggerAlertAtom,
        id,
        triggerPrice,
        undefined,
        targetPrice,
        evidence,
      ) as Promise<BrowserAlertTriggerAttempt<Alert>>,
    expireAlert: (id, expiredAtMs, reason) =>
      store.set(expireAlertAtom, id, expiredAtMs, reason) as
        | Alert
        | undefined,
    resetAlert: (id) => store.set(resetAlertAtom, id),
    clearTriggered: () => store.set(clearTriggeredAtom),
    clearExpired: () => store.set(clearExpiredAtom),
    clearHistory: () => store.set(clearHistoryAtom),
    setSettings: (patch) => store.set(setSettingsAtom, patch),
    hydrate: () => store.set(hydrateAtom),
    add: (symbol, price, condition?) =>
      store.set(addAlertAtom, symbol, price, condition) as Alert,
    remove: (id) => store.set(removeAlertAtom, id),
    clear: () => store.set(clearAlertsAtom),
  };
});

// ── Compatibility hook ───────────────────────────────────────────────────────
export function useAlertStore(): AlertStoreInterface;
export function useAlertStore<T>(
  selector: (state: AlertStoreInterface) => T,
): T;
export function useAlertStore<T>(
  selector?: (state: AlertStoreInterface) => T,
): AlertStoreInterface | T {
  const combined = useAtomValue(alertCombinedAtom);
  if (!selector) return combined;
  return selector(combined);
}

// Static getState() for non-React code.
export function getAlertState(): AlertStoreInterface {
  return getDefaultStore().get(alertCombinedAtom);
}

/** Selector: all alerts that should render a live price line (active only). */
export const selectActiveAlerts = (s: AlertStoreInterface) => s.alerts;
