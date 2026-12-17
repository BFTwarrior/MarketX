"use client";

import { sanitizeTechnicalAlertTarget } from "@/services/dynamicAlertTargets";
import { normalizeAlertSymbol } from "@/services/alertSymbols";
import { isAlertCondition, sanitizeAlertMessage, sanitizeAlertNote } from "@/services/alertValidation";
import {
  ALERT_EXPIRY_KINDS, MAX_ALERT_MESSAGE_LENGTH, MAX_ALERT_NOTE_LENGTH, alertChannelFlags,
  alertChannelsFromFlags, expiresAtForExpiryKind, type Alert, type AlertExpiryKind,
} from "./alertModel";

export function resolveExpiresAt(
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

export function validateAlertPatch(patch: Partial<Omit<Alert, "id">>) {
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
  return safePatch;
}
