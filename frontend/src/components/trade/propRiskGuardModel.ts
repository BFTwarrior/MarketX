"use client";

import {
  findExactPropRiskProfile,
} from "@/services/execution/propRiskProfile";
import type {
  PropRiskActions,
  PropRiskGuard,
  PropRiskProfile,
  PropRiskReason,
  PropRiskRules,
} from "@/types/execution";

/**
 * Presentation model for the prop-firm risk guard: the default rules/actions a
 * new guard starts from, the editable draft shape, and the pure helpers that
 * translate a guard assignment into form values, group profiles, and format
 * money/percent/labels.
 *
 * Extracted from `PropRiskGuardCard.tsx` so the card is about fetching, editing
 * and saving, while "what a draft means and how it is rendered" lives here and
 * can be reasoned about without a React tree.
 *
 * Rule for future work: no React, no store, no API calls in this module.
 */

export const REASON_LABELS: Record<PropRiskReason, string> = {
  DAILY_LOSS_WARNING: "Sắp chạm giới hạn lỗ ngày",
  MAX_LOSS_WARNING: "Sắp chạm giới hạn lỗ tối đa",
  DAILY_LOSS_SAFETY_BUFFER: "Đã chạm vùng an toàn lỗ ngày",
  MAX_LOSS_SAFETY_BUFFER: "Đã chạm vùng an toàn lỗ tối đa",
  DAILY_LOSS_LIMIT_BREACHED: "Đã vượt giới hạn lỗ ngày",
  MAX_LOSS_LIMIT_BREACHED: "Đã vượt giới hạn lỗ tối đa",
  DAILY_PROFIT_TARGET_REACHED: "Đã đạt mục tiêu lợi nhuận ngày",
  UNPROTECTED_EXPOSURE: "Phát hiện position hoặc pending order không có Stop Loss",
  TELEMETRY_STALE: "Dữ liệu tài khoản không còn đủ mới",
  STATE_UNAVAILABLE: "Chưa có trạng thái rủi ro tin cậy",
};

export const DEFAULT_RULES: PropRiskRules = {
  dailyLossLimitBasisPoints: 500,
  maxLossLimitBasisPoints: 1_000,
  dailyLossReference: "startOfDayBalance",
  maxLossMode: "static",
  maxRiskPerTradeBasisPoints: 100,
  maxTotalOpenRiskBasisPoints: 300,
  requireStopLoss: true,
  warningBufferBasisPoints: 100,
  emergencyBufferBasisPoints: 50,
  dailyProfitTargetBasisPoints: null,
  profitTargetBasisPoints: null,
  bestDayLimitBasisPoints: null,
  minimumTradingDays: null,
};

export const DEFAULT_ACTIONS: PropRiskActions = {
  blockNewOrders: true,
  cancelPendingOrders: true,
  closeOpenPositions: true,
  lockAfterProfitTarget: false,
  failClosedOnStaleData: true,
};

export interface GuardDraft {
  enabled: boolean;
  profileId: string;
  initialBalance: string;
  providerCode: string;
  programCode: string;
  displayName: string;
  timezone: string;
  rules: PropRiskRules;
  actions: PropRiskActions;
}

export function draftFromGuard(guard: PropRiskGuard): GuardDraft {
  if (guard.assignment) {
    const exactProfile = findExactPropRiskProfile(
      guard.profiles,
      guard.assignment.profileId,
      guard.assignment.profileVersion,
    );
    return {
      enabled: exactProfile ? guard.assignment.enabled : false,
      profileId: exactProfile ? guard.assignment.profileId : "",
      initialBalance: String(guard.assignment.initialBalance),
      providerCode: guard.assignment.providerCode,
      programCode: guard.assignment.programCode,
      displayName: guard.assignment.displayName,
      timezone: guard.assignment.timezone,
      rules: { ...guard.assignment.rules },
      actions: { ...guard.assignment.actions },
    };
  }

  return {
    enabled: false,
    profileId: "",
    initialBalance: "",
    providerCode: "custom",
    programCode: "custom",
    displayName: "Quỹ tùy chỉnh",
    timezone: "UTC",
    rules: { ...DEFAULT_RULES },
    actions: { ...DEFAULT_ACTIONS },
  };
}

export function mergeCatalogObjectivesWithLocalPolicy(
  catalogRules: PropRiskRules,
  currentRules?: PropRiskRules,
): PropRiskRules {
  if (!currentRules) return { ...catalogRules };
  return {
    ...catalogRules,
    maxRiskPerTradeBasisPoints: currentRules.maxRiskPerTradeBasisPoints,
    maxTotalOpenRiskBasisPoints: currentRules.maxTotalOpenRiskBasisPoints,
    requireStopLoss: currentRules.requireStopLoss,
    warningBufferBasisPoints: currentRules.warningBufferBasisPoints,
    emergencyBufferBasisPoints: currentRules.emergencyBufferBasisPoints,
    dailyProfitTargetBasisPoints: currentRules.dailyProfitTargetBasisPoints ?? null,
  };
}

export function groupProfiles(
  profiles: readonly PropRiskProfile[],
): Array<[string, PropRiskProfile[]]> {
  const groups = new Map<string, PropRiskProfile[]>();
  for (const profile of profiles) {
    const group = groups.get(profile.providerCode) ?? [];
    group.push(profile);
    groups.set(profile.providerCode, group);
  }
  return Array.from(groups.entries());
}

export function createMoneyFormatter(currency: string) {
  const formatter = new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: currency || "USD",
    maximumFractionDigits: 2,
  });
  return (value: number) => formatter.format(value);
}

export function formatMoneyResult(
  value: number,
  initialBalance: number,
  format: (value: number) => string,
) {
  const percentage = initialBalance > 0 ? (value / initialBalance) * 100 : 0;
  return `${format(value)} (${percentage.toFixed(1)}%)`;
}

export function formatPercent(basisPoints: number) {
  return `${basisPoints / 100}%`;
}

export function dailyReferenceLabel(reference: PropRiskRules["dailyLossReference"]) {
  return reference === "startOfDayBalance" ? "balance đầu ngày" : "vốn gốc";
}

export function maxLossModeLabel(mode: PropRiskRules["maxLossMode"]) {
  return mode === "endOfDayTrailing" ? "EOD trailing" : "static";
}
