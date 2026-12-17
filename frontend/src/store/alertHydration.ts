"use client";

import { atom } from "jotai";
import { localStore } from "@/services/storage";
import {
  alertsAtom, clearedAlertLogKeysAtom, expiredAlertsAtom, historyAtom, settingsAtom,
  triggeredAlertsAtom,
} from "./alertState";
import { sanitizeTechnicalAlertEvidence, sanitizeTechnicalAlertTarget } from "@/services/dynamicAlertTargets";
import { normalizeAlertSymbol } from "@/services/alertSymbols";
import { isAlertCondition, sanitizeAlertMessage, sanitizeAlertNote, sanitizeAlertSource } from "@/services/alertValidation";
import {
  ALERT_EXPIRY_KINDS, DEFAULT_SETTINGS, STORAGE_KEY, alertChannelsFromFlags, type Alert, type
  AlertExpiryKind, type PersistShape,
} from "./alertModel";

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
