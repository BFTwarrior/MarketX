"use client";

import type {
  CopyRoutePreview,
  CopyTargetDraft,
} from "@/types/execution";
import type { CopyTargetAvailability } from "@/services/execution/copyRouting";
import type { Translate, TranslationKey } from "@/i18n/localization";

/**
 * Presentation model for the copy-routing panel inside the trade workspace:
 * validation-error keys, allocation-mode labels, availability copy, and the
 * small numeric formatters.
 *
 * Extracted from `TradeWorkspace.tsx` so that file holds the layout and data
 * flow of the workspace shell, while the copy-routing vocabulary lives beside
 * the panel that uses it.
 *
 * Rule for future work: pure functions only — no React, no store, no API.
 */

export function copyTargetConfigError(
  target: CopyTargetDraft,
  t: Translate,
): string | null {
  if (
    target.allocationMode === "fixedQuantity" &&
    !isPositiveNumber(target.fixedQuantity)
  ) {
    return t("copier.oneShot.error.fixed");
  }
  if (
    (target.allocationMode === "multiplier" ||
      target.allocationMode === "equityProportional") &&
    !isPositiveNumber(target.multiplier)
  ) {
    return t("copier.oneShot.error.multiplier");
  }
  if (
    target.allocationMode === "riskPercent" &&
    (!Number.isInteger(target.riskBasisPoints) ||
      (target.riskBasisPoints ?? 0) < 1 ||
      (target.riskBasisPoints ?? 0) > 10_000)
  ) {
    return t("copier.oneShot.error.risk");
  }
  if (target.maxQuantity != null && !isPositiveNumber(target.maxQuantity)) {
    return t("copier.oneShot.error.maxLot");
  }
  return null;
}

export function allocationModeLabel(
  t: Translate,
  mode: CopyTargetDraft["allocationMode"],
): string {
  const keys: Record<CopyTargetDraft["allocationMode"], TranslationKey> = {
    sameQuantity: "copier.allocation.same",
    fixedQuantity: "copier.allocation.fixed",
    multiplier: "copier.allocation.multiplier",
    equityProportional: "copier.allocation.equity",
    riskPercent: "copier.allocation.risk",
  };
  return t(keys[mode]);
}

export function localizeCopyAvailability(
  t: Translate,
  availability: CopyTargetAvailability,
): Pick<CopyTargetAvailability, "label" | "detail"> {
  const keys: Record<string, [TranslationKey, TranslationKey]> = {
    Unavailable: [
      "copier.availability.unavailable",
      "copier.availability.unavailableDescription",
    ],
    Ready: [
      "copier.availability.ready",
      "copier.availability.readyDescription",
    ],
    "Offline · waits 5 min": [
      "copier.availability.waiting",
      "copier.availability.waitingDescription",
    ],
    "EA update required": [
      "copier.availability.update",
      "copier.availability.updateDescription",
    ],
    "Trading disabled": [
      "copier.availability.tradingDisabled",
      "copier.availability.tradingDisabledDescription",
    ],
    Disabled: [
      "copier.availability.disabled",
      "copier.availability.notReadyDescription",
    ],
    "Not ready": [
      "copier.availability.notReady",
      "copier.availability.notReadyDescription",
    ],
  };
  const pair = keys[availability.label];
  return pair
    ? { label: t(pair[0]), detail: t(pair[1]) }
    : { label: availability.label, detail: availability.detail };
}

export function copyPreviewReasonKey(
  reason: Extract<CopyRoutePreview, { status: "blocked" }>["reason"],
): TranslationKey {
  const keys: Record<
    Extract<CopyRoutePreview, { status: "blocked" }>["reason"],
    TranslationKey
  > = {
    TARGET_DISABLED: "copier.oneShot.reason.targetDisabled",
    TARGET_NOT_FOUND: "copier.oneShot.reason.targetNotFound",
    TARGET_NOT_READY: "copier.oneShot.reason.targetNotReady",
    TARGET_CANNOT_TRADE: "copier.oneShot.reason.targetCannotTrade",
    SOURCE_EQUITY_REQUIRED: "copier.oneShot.reason.sourceEquity",
    TARGET_EQUITY_REQUIRED: "copier.oneShot.reason.targetEquity",
    INVALID_QUANTITY: "copier.oneShot.reason.invalidQuantity",
  };
  return keys[reason];
}

export function isPositiveNumber(value: number | undefined): value is number {
  return value != null && Number.isFinite(value) && value > 0;
}

export function formatLot(value: number): string {
  return value.toFixed(4).replace(/\.?0+$/, "");
}
