import type { RiskMetrics } from "@/types";
import type { Mt5SymbolInfo } from "@/types/mt5";
import {
  calculateRiskAmount, normalizePositionVolume as normalizeGenericVolume, type VolumeRules,
} from "./positionSizing";

/** The subset of MT5 symbol data required by the calculator. */
export type PositionLotSymbolInfo = Pick<
  Mt5SymbolInfo,
  | "tickSize"
  | "point"
  | "tickValue"
  | "tickValueLoss"
  | "tickValueProfit"
  | "minLot"
  | "maxLot"
  | "lotStep"
  | "contractSize"
  | "calcMode"
  | "currencyBase"
  | "currencyProfit"
  | "currencyMargin"
  | "marginInitial"
  | "marginMaintenance"
  | "marginHedged"
  | "spread"
  | "stopLevel"
  | "minStopDistance"
> & {
  /** Used only for conservative inference when older bridges omit calcMode. */
  chartSymbol?: string;
  brokerSymbol?: string;
  /** Optional conversion rates supplied by a broker/quote adapter. */
  lossConversionRate?: number;
  profitConversionRate?: number;
  baseToAccountRate?: number;
  profitToAccountRate?: number;
  marginToAccountRate?: number;
};

export type Mt5PositionSide = "long" | "short" | "buy" | "sell";
export type Mt5CommissionType = "currency" | "percent";
export type Mt5AccountBasis =
  | "balance"
  | "equity"
  | "balanceMinusRisk";

const DEFAULT_TICK_SIZE = 0.0001;
const DEFAULT_TICK_VALUE = 1;
export const DEFAULT_MIN_LOT = 0.01;
const DEFAULT_MAX_LOT = 1;
const DEFAULT_LOT_STEP = 0.01;

export function positiveNumber(
  value: number | null | undefined,
  fallback: number,
): number {
  return Number.isFinite(value) && Number(value) > 0 ? Number(value) : fallback;
}

export function nonNegativeNumber(
  value: number | null | undefined,
  fallback = 0,
): number {
  return Number.isFinite(value) && Number(value) >= 0 ? Number(value) : fallback;
}

export function rawNumber(value: number | null | undefined): number | undefined {
  return Number.isFinite(value) ? Number(value) : undefined;
}

function decimalPlacesFromStep(step: number): number {
  const safeStep = positiveNumber(step, DEFAULT_LOT_STEP);
  const text = safeStep.toString().toLowerCase();
  if (text.includes("e-")) {
    const exponent = Number(text.split("e-")[1]);
    return Number.isFinite(exponent) ? Math.max(0, exponent) : 0;
  }
  const dot = text.indexOf(".");
  return dot === -1 ? 0 : Math.max(0, text.length - dot - 1);
}

/** Return a usable positive trade tick size. */
export function positionTickSize(symbolInfo: PositionLotSymbolInfo): number {
  return positiveNumber(
    symbolInfo.tickSize,
    positiveNumber(symbolInfo.point, DEFAULT_TICK_SIZE),
  );
}

/**
 * Legacy-compatible single tick value accessor.  New code should prefer the
 * direction-specific loss/profit accessors below when the broker supplies
 * them.
 */
export function positionTickValue(symbolInfo: PositionLotSymbolInfo): number {
  return positiveNumber(
    symbolInfo.tickValue,
    positiveNumber(symbolInfo.tickValueLoss, DEFAULT_TICK_VALUE),
  );
}

export function positionTickValueLoss(
  symbolInfo: PositionLotSymbolInfo,
): number {
  const explicit = rawNumber(symbolInfo.tickValueLoss);
  if (explicit !== undefined) return Math.max(0, explicit);
  const shared = rawNumber(symbolInfo.tickValue);
  return shared === undefined ? DEFAULT_TICK_VALUE : Math.max(0, shared);
}

export function positionTickValueProfit(
  symbolInfo: PositionLotSymbolInfo,
): number {
  const explicit = rawNumber(symbolInfo.tickValueProfit);
  if (explicit !== undefined) return Math.max(0, explicit);
  const shared = rawNumber(symbolInfo.tickValue);
  return shared === undefined ? DEFAULT_TICK_VALUE : Math.max(0, shared);
}

export function positionStopTicks(
  entryPrice: number,
  stopPrice: number,
  symbolInfo: PositionLotSymbolInfo,
): number {
  if (
    !Number.isFinite(entryPrice) ||
    !Number.isFinite(stopPrice) ||
    entryPrice <= 0 ||
    stopPrice <= 0
  ) {
    return 0;
  }
  const tickSize = positionTickSize(symbolInfo);
  return Math.max(0, Math.round(Math.abs(entryPrice - stopPrice) / tickSize));
}

export function normalizePositionVolume(
  value: number,
  symbolInfo: PositionLotSymbolInfo,
): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return normalizeGenericVolume(value, volumeRules(symbolInfo));
}

export function formatPositionVolume(
  value: number,
  symbolInfo: PositionLotSymbolInfo,
): string {
  const lotStep = positiveNumber(symbolInfo.lotStep, DEFAULT_LOT_STEP);
  const decimals = Math.min(Math.max(decimalPlacesFromStep(lotStep), 0), 8);
  const fixed = normalizePositionVolume(value, symbolInfo).toFixed(decimals);
  return fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
}

export function positionRiskAmount(
  accountSize: number | null | undefined,
  riskValue: number | null | undefined,
  riskUnit: "%" | "amount" | null | undefined,
): number | null {
  if (!Number.isFinite(riskValue) || Number(riskValue) <= 0) return null;
  if ((riskUnit ?? "%") === "amount") return Number(riskValue);
  if (!Number.isFinite(accountSize) || Number(accountSize) <= 0) return null;
  return calculateRiskAmount({
    accountSize: Number(accountSize),
    riskValue: Number(riskValue),
    riskMode: "percent",
  });
}

export function calculatePositionVolumeFromRisk({
  entryPrice,
  stopPrice,
  riskAmount,
  symbolInfo,
}: {
  entryPrice: number;
  stopPrice: number;
  riskAmount: number;
  symbolInfo: PositionLotSymbolInfo;
}): number | null {
  if (!Number.isFinite(riskAmount) || riskAmount <= 0) return null;
  const stopTicks = positionStopTicks(entryPrice, stopPrice, symbolInfo);
  const moneyPerLotAtStop =
    stopTicks * positionTickValueLoss(symbolInfo);
  if (moneyPerLotAtStop <= 0) return null;
  return normalizePositionVolume(riskAmount / moneyPerLotAtStop, symbolInfo);
}

export interface Mt5PositionSizerInput {
  entryPrice?: number;
  stopPrice?: number;
  targetPrice?: number;
  side?: Mt5PositionSide;
  riskPct?: number;
  riskValue?: number;
  riskUnit?: "%" | "amount";
  accountSize?: number;
  balance?: number;
  equity?: number;
  accountBasis?: Mt5AccountBasis;
  /** Existing portfolio loss used by MT5's balance-minus-risk mode. */
  existingRiskMoney?: number;
  freeMargin?: number;
  accountCurrency?: string;
  lossConversionRate?: number;
  profitConversionRate?: number;
  baseToAccountRate?: number;
  profitToAccountRate?: number;
  marginToAccountRate?: number;
  commission?: number;
  commissionPerLot?: number;
  commissionType?: Mt5CommissionType;
  volumeOverride?: number;
  customLeverage?: number;
  leverage?: number;
  marginRate?: number;
  maxPositionSizeByMargin?: number;
  capByMargin?: boolean;
  bidPrice?: number;
  askPrice?: number;
  spreadPrice?: number;
  spreadAdjustmentSL?: boolean;
  spreadAdjustmentTP?: boolean;
  moneyPrecision?: number;
  /** If true, a missing stop returns the broker minimum for compatibility. */
  fallbackToMinimumWithoutStop?: boolean;
  symbolInfo: PositionLotSymbolInfo;
}

export interface Mt5PositionRiskMetrics extends RiskMetrics {
  accountSize: number;
  riskUnit: "%" | "amount";
  riskMoney: number;
  targetRisk: number;
  rawPositionSize: number;
  stopTicks: number;
  targetTicks: number;
  stopDistance: number;
  targetDistance: number;
  lossTickValue: number;
  profitTickValue: number;
  lossPerPriceUnit: number;
  profitPerPriceUnit: number;
  lossPerLot: number;
  rewardPerLot: number;
  commissionPerLot: number;
  commissionRoundTrip: number;
  grossRewardAmount: number;
  marginPerLot: number;
  positionMargin: number;
  maxPositionSizeByMargin: number | null;
  marginCapped: boolean;
  minVolumeApplied: boolean;
  maxVolumeApplied: boolean;
  side: "long" | "short" | null;
  warnings: string[];
}

export function volumeRules(info: PositionLotSymbolInfo): VolumeRules {
  return {
    min: positiveNumber(info.minLot, DEFAULT_MIN_LOT),
    max: positiveNumber(info.maxLot, DEFAULT_MAX_LOT),
    step: positiveNumber(info.lotStep, DEFAULT_LOT_STEP),
    clampToMin: true,
  };
}
