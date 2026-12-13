"use client";
/**
 * Alert Store (Phase 2) — TradingView-style price alerts.
 *
 * Converted from Zustand to Jotai atoms. Each state field is an individual
 * atom; each action is a write atom. A compatibility `useAlertStore` hook
 * and `getAlertState()` for non-React code keep the existing API.
 */
import { atom, useAtomValue } from "jotai";
import { getDefaultStore } from "jotai";
import { uid } from "@/utils/id";
import { localStore } from "@/services/storage";
import {
  alertsAtom,
  clearedAlertLogKeysAtom,
  editingAlertIdAtom,
  expiredAlertsAtom,
  historyAtom,
  selectedAlertIdAtom,
  settingsAtom,
  triggeredAlertsAtom,
} from "./alertState";

import {
  alertTickAtom,
  persist,
  queueAlertSync,
  queueHistoryClear,
  queueSettingsSync,
} from "./alertPersistence";
import {
  applyRemoteAlertsAtom,
  applyRemoteNotificationSettingsAtom,
  resetAlertsToDefaultsAtom,
} from "./alertRemoteSync";

import {
  createAlert as createRemoteAlert,
  deleteAlert as deleteRemoteAlert,
  localAlertToCreate,
  localAlertToPatch,
  patchAlert as patchRemoteAlert,
} from "@/services/api/resources/alertsApi";
import {
  hasAlertArmingChange,
} from "@/services/alertConditions";
import type { DrawingAlertSnapshot } from "@/components/chart/drawing/alerts/drawingAlertCapabilities";
import type {
  TechnicalAlertTarget,
} from "@/types/technicalAlerts";
import {
  sanitizeTechnicalAlertEvidence,
  sanitizeTechnicalAlertTarget,
} from "@/services/dynamicAlertTargets";
import type { BrowserAlertTriggerAttempt } from "@/services/notifications/browserAlertTriggerQueue";
import { normalizeAlertSymbol } from "@/services/alertSymbols";
import {
  isAlertCondition,
  sanitizeAlertMessage,
  sanitizeAlertNote,
  sanitizeAlertSource,
} from "@/services/alertValidation";
import {
  activeChartSlotAtom,
  alertChartOwnersAtom,
  chartPanesAtom,
  setAlertChartOwnerAtom,
} from "./replayLayoutStore";

// Re-exported so the 58 call sites that import alert vocabulary from this
// keep working after the types moved to `alertModel.ts`.
import {
  ALERT_EXPIRY_KINDS,
  CONDITION_LABEL,
  CONDITION_SYMBOL,
  DEFAULT_SETTINGS,
  MAX_ALERT_MESSAGE_LENGTH,
  MAX_ALERT_NOTE_LENGTH,
  RECURRING_REARM_MS,
  STORAGE_KEY,
  alertLogSnapshotKey,
  alertChannelFlags,
  alertChannelsFromFlags,
  expiresAtForExpiryKind,
  type Alert,
  type AlertChannel,
  type AlertCondition,
  type AlertExpiryKind,
  type AlertSettings,
  type CreateAlertInput,
  type PersistShape,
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

// ── Expiry / channel helpers ─────────────────────────────────────────────────

function resolveExpiresAt(
  kind: AlertExpiryKind,
  explicit: number | null | undefined,
  nowMs: number,
): number | null {
  if (kind === "never") return null;
  const resolved =
    explicit === undefined || explicit === null
      ? expiresAtForExpiryKind(kind, nowMs)
      : explicit;
  if (
    resolved === null ||
    !Number.isFinite(resolved) ||
    resolved <= 0
  ) {
    throw new Error("Alert expiry is invalid.");
  }
  return resolved;
}

function defaultChannelsFromSettings(settings: AlertSettings): AlertChannel[] {
  const channels: AlertChannel[] = [];
  if (settings.toast) channels.push("popup");
  if (settings.sound) channels.push("sound");
  if (settings.browser) channels.push("browser");
  if (settings.push) channels.push("push");
  if (settings.telegram) channels.push("telegram");
  if (settings.discord) channels.push("discord");
  return channels;
}

// ── Write atoms: CRUD ────────────────────────────────────────────────────────

export const createAlertAtom = atom(
  null,
  (get, set, input: CreateAlertInput): Alert => {
    const settings = get(settingsAtom);
    const symbol = normalizeAlertSymbol(input.symbol);
    if (!symbol) throw new Error("Cannot create an alert without a symbol.");
    if (!isAlertCondition(input.condition)) {
      throw new Error("Cannot create an alert with an unsupported condition.");
    }
    if (!Number.isFinite(input.price) || input.price <= 0) {
      throw new Error("Cannot create an alert with an invalid target price.");
    }
    const rawNote = input.note?.trim() || "";
    if ([...rawNote].length > MAX_ALERT_NOTE_LENGTH) {
      throw new Error(
        `Alert note cannot exceed ${MAX_ALERT_NOTE_LENGTH} characters.`,
      );
    }
    const note = sanitizeAlertNote(rawNote);
    const rawMessage = input.message?.trim() || "";
    if ([...rawMessage].length > MAX_ALERT_MESSAGE_LENGTH) {
      throw new Error(
        `Alert message cannot exceed ${MAX_ALERT_MESSAGE_LENGTH} characters.`,
      );
    }
    const message = sanitizeAlertMessage(rawMessage) ?? "";
    const messageCustom = input.messageCustom ?? message.length > 0;
    const expiryKind = input.expiryKind ?? "never";
    if (!ALERT_EXPIRY_KINDS.includes(expiryKind)) {
      throw new Error("Alert expiry kind is unsupported.");
    }
    const nowMs = Date.now();
    const expiresAt = resolveExpiresAt(expiryKind, input.expiresAt, nowMs);
    if (expiresAt !== null && expiresAt * 1000 <= nowMs) {
      throw new Error("Alert expiry must be in the future.");
    }
    const channels = input.channels ?? defaultChannelsFromSettings(settings);
    const channelFlags = alertChannelFlags(channels);
    const source = sanitizeAlertSource(input.source);
    if (input.source !== undefined && !source) {
      throw new Error("Cannot create an alert with invalid drawing provenance.");
    }
    const technicalTarget = sanitizeTechnicalAlertTarget(input.technicalTarget);
    if (input.technicalTarget !== undefined && !technicalTarget) {
      throw new Error("Cannot create an alert with an invalid technical target.");
    }
    const createdAt = nowMs / 1000;
    const alert: Alert = {
      id: uid("alert"),
      symbol,
      condition: input.condition,
      price: input.price,
      status: "active",
      enabled: true,
      locked: false,
      createdAt,
      updatedAt: createdAt,
      armingRevision: 1,
      note,
      recurring: input.recurring ?? false,
      expiryKind,
      expiresAt,
      message,
      messageCustom,
      channels: alertChannelsFromFlags(channelFlags),
      notificationSchedule: input.notificationSchedule ?? { mode: "24/7" },
      ...channelFlags,
      source,
      technicalTarget,
    };
    set(alertsAtom, [alert, ...get(alertsAtom)]);
    const activeSlot = get(activeChartSlotAtom);
    const activePane = get(chartPanesAtom).find(
      (pane) => pane.slot === activeSlot,
    );
    set(setAlertChartOwnerAtom, {
      alertId: alert.id,
      chartId: activePane?.id,
    });
    persist();
    queueAlertSync(get, alert.id, "create", () =>
      createRemoteAlert(localAlertToCreate(alert)),
    );
    return alert;
  },
);

export const updateAlertAtom = atom(
  null,
  (get, set, id: string, patch: Partial<Omit<Alert, "id">>) => {
    const existing =
      get(alertsAtom).find((alert) => alert.id === id) ??
      get(triggeredAlertsAtom).find((alert) => alert.id === id) ??
      get(expiredAlertsAtom).find((alert) => alert.id === id);
    if (!existing) return;
    let safePatch = { ...patch };
    if (Object.prototype.hasOwnProperty.call(patch, "symbol")) {
      const symbol = normalizeAlertSymbol(patch.symbol ?? "");
      if (!symbol) throw new Error("Alert symbol cannot be empty.");
      safePatch.symbol = symbol;
    }
    if (Object.prototype.hasOwnProperty.call(patch, "condition")) {
      if (!isAlertCondition(patch.condition)) {
        throw new Error("Alert condition is unsupported.");
      }
      safePatch.condition = patch.condition;
    }
    if (
      Object.prototype.hasOwnProperty.call(patch, "price") &&
      (typeof patch.price !== "number" ||
        !Number.isFinite(patch.price) ||
        patch.price <= 0)
    ) {
      throw new Error("Alert target price must be greater than zero.");
    }
    if (Object.prototype.hasOwnProperty.call(patch, "note")) {
      const rawNote = patch.note?.trim() || "";
      if ([...rawNote].length > MAX_ALERT_NOTE_LENGTH) {
        throw new Error(
          `Alert message cannot exceed ${MAX_ALERT_NOTE_LENGTH} characters.`,
        );
      }
      safePatch.note = sanitizeAlertNote(rawNote);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "message")) {
      const rawMessage = patch.message?.trim() || "";
      if ([...rawMessage].length > MAX_ALERT_MESSAGE_LENGTH) {
        throw new Error(
          `Alert message cannot exceed ${MAX_ALERT_MESSAGE_LENGTH} characters.`,
        );
      }
      safePatch.message = sanitizeAlertMessage(rawMessage) ?? "";
      safePatch.messageCustom = patch.messageCustom ?? true;
    } else if (Object.prototype.hasOwnProperty.call(patch, "messageCustom")) {
      safePatch.messageCustom = patch.messageCustom;
    }
    if (Object.prototype.hasOwnProperty.call(patch, "expiryKind")) {
      const kind = patch.expiryKind;
      if (!kind || !ALERT_EXPIRY_KINDS.includes(kind)) {
        throw new Error("Alert expiry kind is unsupported.");
      }
      if (kind === "never") {
        safePatch.expiresAt = null;
      } else {
        const nowMs = Date.now();
        const expiresAt = resolveExpiresAt(kind, patch.expiresAt, nowMs);
        if (expiresAt === null || expiresAt * 1000 <= nowMs) {
          throw new Error("Alert expiry must be in the future.");
        }
        safePatch.expiresAt = expiresAt;
      }
    } else if (Object.prototype.hasOwnProperty.call(patch, "expiresAt")) {
      const expiresAt = patch.expiresAt;
      if (expiresAt === null) {
        safePatch.expiryKind = "never";
      } else if (
        typeof expiresAt !== "number" ||
        !Number.isFinite(expiresAt) ||
        expiresAt * 1000 <= Date.now()
      ) {
        throw new Error("Alert expiry must be in the future.");
      } else {
        safePatch.expiryKind = "custom";
      }
    }
    if (Object.prototype.hasOwnProperty.call(patch, "channels")) {
      const flags = alertChannelFlags(patch.channels ?? []);
      safePatch = {
        ...safePatch,
        ...flags,
        channels: alertChannelsFromFlags(flags),
      };
    }
    if (Object.prototype.hasOwnProperty.call(patch, "source")) {
      // Provenance is immutable once an alert exists. Sending it in a patch
      // would be ignored by the backend and leave the two stores divergent.
      throw new Error("Alert drawing provenance cannot be edited.");
    }
    if (Object.prototype.hasOwnProperty.call(patch, "technicalTarget")) {
      const technicalTarget = sanitizeTechnicalAlertTarget(patch.technicalTarget);
      if (!technicalTarget) {
        throw new Error("Cannot update an alert with an invalid technical target.");
      }
      safePatch = { ...safePatch, technicalTarget };
    }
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

export const duplicateAlertAtom = atom(
  null,
  (get, set, id: string): Alert | undefined => {
    const src =
      get(alertsAtom).find((a) => a.id === id) ??
      get(triggeredAlertsAtom).find((a) => a.id === id) ??
      get(expiredAlertsAtom).find((a) => a.id === id);
    if (!src) return undefined;
    const clone: Alert = {
      ...src,
      id: uid("alert"),
      status: "active",
      createdAt: Date.now() / 1000,
      updatedAt: Date.now() / 1000,
      armingRevision: 1,
      triggeredAt: undefined,
      expiredAt: undefined,
      triggerPrice: undefined,
      evaluatedTargetPrice: undefined,
      triggerEvidence: undefined,
    };
    set(alertsAtom, [clone, ...get(alertsAtom)]);
    set(setAlertChartOwnerAtom, {
      alertId: clone.id,
      chartId: get(alertChartOwnersAtom)[src.id],
    });
    set(selectedAlertIdAtom, clone.id);
    persist();
    queueAlertSync(get, clone.id, "duplicate", () =>
      createRemoteAlert(localAlertToCreate(clone)),
    );
    return clone;
  },
);

// ── Write atoms: selection / editing ─────────────────────────────────────────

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

// ── Write atoms: hydration ───────────────────────────────────────────────────

export const hydrateAtom = atom(null, (_get, set) => {
  const saved = localStore.get<PersistShape | null>(STORAGE_KEY, null);
  if (!saved) return;
  const migrate = (a: Alert): Alert | undefined => {
    const symbol = normalizeAlertSymbol(a.symbol ?? "");
    if (
      !symbol ||
      !isAlertCondition(a.condition) ||
      !Number.isFinite(a.price) ||
      a.price <= 0
    ) {
      return undefined;
    }
    const technicalTarget = sanitizeTechnicalAlertTarget(a.technicalTarget);
    if (a.technicalTarget !== undefined && !technicalTarget) return undefined;
    const source = sanitizeAlertSource(a.source);
    const triggerEvidence = sanitizeTechnicalAlertEvidence(a.triggerEvidence);
    const note = sanitizeAlertNote(a.note);
    const createdAt =
      typeof a.createdAt === "number" && Number.isFinite(a.createdAt) && a.createdAt > 0
        ? a.createdAt
        : Date.now() / 1000;
    const updatedAt =
      typeof a.updatedAt === "number" && Number.isFinite(a.updatedAt) && a.updatedAt > 0
        ? a.updatedAt
        : createdAt;
    let expiryKind: AlertExpiryKind = ALERT_EXPIRY_KINDS.includes(
      a.expiryKind as AlertExpiryKind,
    )
      ? (a.expiryKind as AlertExpiryKind)
      : "never";
    let expiresAt =
      typeof a.expiresAt === "number" &&
      Number.isFinite(a.expiresAt) &&
      a.expiresAt > 0
        ? a.expiresAt
        : null;
    if (expiryKind === "never") {
      expiresAt = null;
    } else if (expiresAt === null) {
      // A persisted preset without a concrete timestamp cannot be evaluated;
      // fail closed to the legacy "never expires" behaviour.
      expiryKind = "never";
    }
    const message = sanitizeAlertMessage(a.message) ?? "";
    const messageCustom = a.messageCustom ?? message.length > 0;
    const channelFlags = {
      toast: a.toast ?? true,
      sound: a.sound ?? true,
      email: a.email ?? false,
      emailPlain: a.emailPlain ?? false,
      webhook: a.webhook ?? false,
      browser: a.browser ?? false,
      push: a.push ?? false,
      telegram: a.telegram ?? false,
      discord: a.discord ?? false,
    };
    return {
      ...a,
      symbol,
      condition: a.condition,
      enabled: a.enabled ?? true,
      locked: a.locked ?? false,
      createdAt,
      updatedAt,
      armingRevision: Math.max(
        1,
        Math.trunc(
          typeof a.armingRevision === "number" && Number.isFinite(a.armingRevision)
            ? a.armingRevision
            : updatedAt,
        ),
      ),
      expiryKind,
      expiresAt,
      message,
      messageCustom,
      ...channelFlags,
      channels: alertChannelsFromFlags(channelFlags),
      notificationSchedule:
        a.notificationSchedule?.mode === "24/7" ||
        a.notificationSchedule?.mode === "custom"
          ? a.notificationSchedule
          : { mode: "24/7" },
      note,
      source,
      triggerEvidence,
      technicalTarget,
    };
  };
  const migrateAll = (alerts: Alert[]): Alert[] => alerts
    .map(migrate)
    .filter((alert): alert is Alert => Boolean(alert));
  set(alertsAtom, migrateAll(saved.alerts ?? []));
  set(triggeredAlertsAtom, migrateAll(saved.triggeredAlerts ?? []));
  set(expiredAlertsAtom, migrateAll(saved.expiredAlerts ?? []));
  set(
    historyAtom,
    (saved.history ?? [])
      .map((entry) => ({
        ...entry,
        symbol: normalizeAlertSymbol(entry.symbol ?? ""),
      }))
      .filter(
        (entry) =>
          entry.symbol &&
          isAlertCondition(entry.condition) &&
          Number.isFinite(entry.targetPrice) &&
          entry.targetPrice > 0 &&
          Number.isFinite(entry.triggerPrice) &&
          entry.triggerPrice > 0 &&
          Number.isFinite(entry.triggerTime) &&
          entry.triggerTime > 0,
      ),
  );
  set(clearedAlertLogKeysAtom, Array.isArray(saved.clearedLogKeys)
    ? saved.clearedLogKeys.filter((key): key is string => typeof key === "string")
    : []);
  set(settingsAtom, { ...DEFAULT_SETTINGS, ...(saved.settings ?? {}) });
});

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
