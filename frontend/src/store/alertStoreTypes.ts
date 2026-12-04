"use client";

import type {
  Alert,
  AlertCondition,
  AlertHistoryEntry,
  AlertSettings,
  CreateAlertInput,
} from "./alertModel";
import type { TechnicalAlertEvidence } from "@/types/technicalAlerts";
import type { BrowserAlertTriggerAttempt } from "@/services/notifications/browserAlertTriggerQueue";

/**
 * The shape of the alert store as callers see it: the state fields plus the
 * action bag, which `useAlertStore()` and `getAlertState()` both return.
 *
 * Extracted from `alertStore.ts`. That file is the alert machine — atoms, sync
 * queue, remote reconciliation — and its actions reference the atoms directly.
 * These interfaces are pure types with no dependencies, so anything that only
 * needs to *describe* the store can import this without pulling in the machine.
 *
 * Rule for future work: types only, no runtime values.
 */

export interface AlertState {
  alerts: Alert[];
  triggeredAlerts: Alert[];
  expiredAlerts: Alert[];
  history: AlertHistoryEntry[];
  settings: AlertSettings;
  selectedAlertId: string | null;
  editingAlertId: string | null;
}

/** Why an active alert left the active set. */
export type AlertExpireReason = "technical-target" | "schedule";

export interface AlertActions {
  createAlert: (input: CreateAlertInput) => Alert;
  updateAlert: (id: string, patch: Partial<Omit<Alert, "id">>) => void;
  deleteAlert: (id: string) => void;
  duplicateAlert: (id: string) => Alert | undefined;
  selectAlert: (id: string | null) => void;
  editAlert: (id: string | null) => void;
  triggerAlert: (
    id: string,
    triggerPrice: number,
    targetPrice?: number,
    evidence?: TechnicalAlertEvidence,
  ) => Promise<BrowserAlertTriggerAttempt<Alert>>;
  expireAlert: (
    id: string,
    expiredAtMs?: number,
    reason?: AlertExpireReason,
  ) => Alert | undefined;
  resetAlert: (id: string) => void;
  clearTriggered: () => void;
  clearExpired: () => void;
  clearHistory: () => void;
  setSettings: (patch: Partial<AlertSettings>) => void;
  hydrate: () => void;
  add: (symbol: string, price: number, condition?: AlertCondition) => Alert;
  remove: (id: string) => void;
  clear: () => void;
}

export type AlertStoreInterface = AlertState & AlertActions;
