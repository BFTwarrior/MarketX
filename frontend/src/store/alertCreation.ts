"use client";

import { atom } from "jotai";
import { uid } from "@/utils/id";
import {
  alertsAtom, expiredAlertsAtom, selectedAlertIdAtom, settingsAtom, triggeredAlertsAtom,
} from "./alertState";
import { persist, queueAlertSync } from "./alertPersistence";
import { createAlert as createRemoteAlert, localAlertToCreate } from "@/services/api/resources/alertsApi";
import { sanitizeTechnicalAlertTarget } from "@/services/dynamicAlertTargets";
import { normalizeAlertSymbol } from "@/services/alertSymbols";
import { isAlertCondition, sanitizeAlertMessage, sanitizeAlertNote, sanitizeAlertSource } from "@/services/alertValidation";
import { activeChartSlotAtom, alertChartOwnersAtom, chartPanesAtom, setAlertChartOwnerAtom } from "./replayLayoutStore";
import {
  ALERT_EXPIRY_KINDS, MAX_ALERT_MESSAGE_LENGTH, MAX_ALERT_NOTE_LENGTH, alertChannelFlags,
  alertChannelsFromFlags, type Alert, type AlertChannel, type AlertSettings, type
  CreateAlertInput,
} from "./alertModel";
import { resolveExpiresAt } from "./alertPatch";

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
