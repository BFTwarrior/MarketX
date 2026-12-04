"use client";

import type { Translate } from "@/i18n/localization";
import type { TranslationKey } from "@/i18n/localization";
import type {
  ContinuousCopyAllocation,
  ContinuousCopyGroupAction,
  ContinuousCopyGroupRuntimeStatus,
  ContinuousCopyTargetRuntimeStatus,
} from "@/types/execution";

/**
 * Presentation model for the continuous copier panel: allocation-mode mapping,
 * action titles, and the runtime/account/validation status translators.
 *
 * Extracted from `ContinuousCopierPanel.tsx` so the panel file is about its
 * editor layout and save flow, while "how a backend status string becomes human
 * copy" is one reviewable unit.
 *
 * Rule for future work: pure functions only — no React, no store, no API.
 */

export function allocationForMode(mode: string): ContinuousCopyAllocation {
  switch (mode) {
    case "fixedQuantity":
      return { mode, quantity: "0.1", unit: "lots" };
    case "multiplier":
      return { mode, multiplier: "1" };
    case "equityProportional":
      return { mode, multiplier: "1" };
    case "riskPercent":
      return { mode, basisPoints: 50 };
    default:
      return { mode: "sameQuantity" };
  }
}

export function allocationWithValue(
  allocation: ContinuousCopyAllocation,
  value: string,
): ContinuousCopyAllocation {
  switch (allocation.mode) {
    case "fixedQuantity":
      return { ...allocation, quantity: value };
    case "multiplier":
    case "equityProportional":
      return { ...allocation, multiplier: value };
    case "riskPercent":
      return {
        ...allocation,
        basisPoints: Math.round(Number(value) * 100),
      };
    case "sameQuantity":
      return allocation;
  }
}

export function continuousActionTitleKey(
  action: ContinuousCopyGroupAction,
): TranslationKey {
  const keys: Record<ContinuousCopyGroupAction, TranslationKey> = {
    pause: "copier.continuous.toast.paused",
    resume: "copier.continuous.toast.resumed",
    reconcile: "copier.continuous.toast.reconcile",
    archive: "copier.continuous.toast.archived",
  };
  return keys[action];
}

export function localizeRuntimeStatus(
  t: Translate,
  status: ContinuousCopyGroupRuntimeStatus | ContinuousCopyTargetRuntimeStatus,
): string {
  const keys: Partial<Record<string, TranslationKey>> = {
    inactive: "copier.runtime.inactive",
    starting: "copier.runtime.starting",
    active: "copier.runtime.active",
    paused: "copier.runtime.paused",
    degraded: "copier.runtime.degraded",
    error: "copier.runtime.error",
    connecting: "copier.runtime.connecting",
    waiting: "copier.runtime.waiting",
  };
  const key = keys[status];
  return key ? t(key) : status;
}

export function localizeAccountStatus(t: Translate, status: string): string {
  const keys: Partial<Record<string, TranslationKey>> = {
    disabled: "copier.account.disabled",
    offline: "copier.account.offline",
    connecting: "copier.account.connecting",
    ready: "copier.account.ready",
    degraded: "copier.account.degraded",
    blocked: "copier.account.blocked",
  };
  const key = keys[status];
  return key ? t(key) : status;
}

export function localizeContinuousValidation(t: Translate, message: string): string {
  const keys: Partial<Record<string, TranslationKey>> = {
    "Group name is required.": "copier.validation.groupName",
    "Choose a source account.": "copier.validation.source",
    "Pair at least one follower account.": "copier.validation.follower",
    "Enable at least one follower before starting the group.":
      "copier.validation.enableFollower",
    "Maximum slippage must be zero or a positive whole number.":
      "copier.validation.slippage",
    "Stale event window must be a positive number of milliseconds.":
      "copier.validation.stale",
    "Reconciliation interval must be a positive number of milliseconds.":
      "copier.validation.reconcile",
    "Magic filter must be a whole number.": "copier.validation.magic",
    "The source account cannot also be a follower.":
      "copier.validation.sourceFollower",
    "Each follower account can appear only once.":
      "copier.validation.uniqueFollower",
    "Risk-percent allocation requires copied stop-loss protection on the initial order.":
      "copier.validation.riskNeedsStop",
    "Every follower must have an account.":
      "copier.validation.followerAccount",
    "Fixed follower lot must be greater than zero.":
      "copier.validation.fixedLot",
    "Follower multiplier must be greater than zero.":
      "copier.validation.multiplier",
    "Follower risk must be between 0.01% and 100%.":
      "copier.validation.risk",
    "Follower maximum lot must be greater than zero.":
      "copier.validation.maxLot",
    "Broker margin cap must be between 0.01% and 100%.":
      "copier.validation.marginCap",
    "Maximum drawdown must be between 0.01% and 100%.":
      "copier.validation.drawdown",
    "Protection distances must be zero or positive whole points.":
      "copier.validation.protectionPoints",
    "Trailing step must be positive when trailing stop is enabled.":
      "copier.validation.trailingStep",
  };
  const key = keys[message];
  return key ? t(key) : message;
}
