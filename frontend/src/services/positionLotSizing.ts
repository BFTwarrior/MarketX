import {
  calculatePositionSizing, roundMoney, roundMoneyDown, roundMoneyDownSigned,
  type PositionSizingResult, type RiskMode,
} from "./positionSizing";
import {
  type Mt5PositionSizerInput, type Mt5PositionRiskMetrics, DEFAULT_MIN_LOT, rawNumber, positiveNumber, nonNegativeNumber,
  positionTickSize, normalizePositionVolume, volumeRules,
} from "./positionLotRules";
import {
  resolveAccountSize, resolveUnitCosts, resolveMarginPerLot, resolveMarginVolumeCap,
  resolveCommission, resolveSpread, resolveSide, isStopOnCorrectSide, isTargetOnCorrectSide,
} from "./positionLotCosts";

export {
  type PositionLotSymbolInfo, type Mt5PositionSide, type Mt5CommissionType, type Mt5AccountBasis,
  type Mt5PositionSizerInput, type Mt5PositionRiskMetrics, positionTickSize, positionTickValue,
  positionTickValueLoss, positionTickValueProfit, positionStopTicks, normalizePositionVolume,
  formatPositionVolume, positionRiskAmount, calculatePositionVolumeFromRisk,
} from "./positionLotRules";

type SizingInput = Mt5PositionSizerInput & { riskPct?: number };

/** Validate trade levels and translate broker metadata to the common sizing inputs. */
function preparePositionSizing(input: SizingInput) {
  const info = input.symbolInfo;
  const entry = rawNumber(input.entryPrice) ?? 0;
  const stop = rawNumber(input.stopPrice);
  const target = rawNumber(input.targetPrice);
  const accountSize = resolveAccountSize(input);
  const riskUnit: "%" | "amount" = input.riskUnit === "amount" ? "amount" : "%";
  const riskValue = rawNumber(input.riskValue) ?? rawNumber(input.riskPct) ?? 0;
  const side = resolveSide(input.side, entry, stop);
  const warnings: string[] = [];
  const tickSize = positionTickSize(info);
  const stopDistanceRaw =
    stop !== undefined && stop > 0 && entry > 0 ? Math.abs(entry - stop) : 0;
  const targetDistanceRaw =
    target !== undefined && target > 0 && entry > 0
      ? Math.abs(target - entry)
      : 0;
  const stopValid = stopDistanceRaw > 0;
  const targetValid = targetDistanceRaw > 0;

  if (!stopValid) warnings.push("STOP_LOSS_REQUIRED");
  if (side && stopValid && !isStopOnCorrectSide(side, entry, stop!)) {
    warnings.push("STOP_LOSS_WRONG_SIDE");
  }
  if (side && targetValid && !isTargetOnCorrectSide(side, entry, target!)) {
    warnings.push("TAKE_PROFIT_WRONG_SIDE");
  }
  const minimumStopDistance = Math.max(
    nonNegativeNumber(info.minStopDistance, 0),
    nonNegativeNumber(info.stopLevel, 0) * positiveNumber(info.point, 0),
  );
  if (stopValid && minimumStopDistance > 0 && stopDistanceRaw < minimumStopDistance) {
    warnings.push("STOP_LOSS_TOO_CLOSE");
  }
  if (targetValid && minimumStopDistance > 0 && targetDistanceRaw < minimumStopDistance) {
    warnings.push("TAKE_PROFIT_TOO_CLOSE");
  }

  const spread = resolveSpread(input);
  const stopDistance =
    stopDistanceRaw + (input.spreadAdjustmentSL ? spread : 0);
  const targetDistance = Math.max(
    0,
    targetDistanceRaw - (input.spreadAdjustmentTP ? spread : 0),
  );
  const unitCosts = resolveUnitCosts(input, entry, stop, target, side, warnings);
  const commissionPerLot = resolveCommission(input, entry, warnings);
  const marginPerLot = resolveMarginPerLot(input, entry, side);
  const maxPositionSizeByMargin = resolveMarginVolumeCap(
    input,
    marginPerLot,
    warnings,
  );
  const rules = volumeRules(info);
  const sizing = calculatePositionSizing({
    accountSize,
    riskValue,
    riskMode: riskUnit === "amount" ? "money" : "percent",
    stopDistance,
    targetDistance:
      stopValid &&
      targetValid &&
      !warnings.includes("TAKE_PROFIT_WRONG_SIDE")
      ? targetDistance
      : 0,
    lossPerPriceUnit: unitCosts.lossPerPriceUnit,
    profitPerPriceUnit: unitCosts.profitPerPriceUnit,
    commissionPerVolumePerSide: commissionPerLot,
    volume:
      rawNumber(input.volumeOverride) !== undefined &&
      Number(input.volumeOverride) > 0
        ? Number(input.volumeOverride)
        : undefined,
    volumeRules: rules,
    maxVolume:
      input.capByMargin === false
        ? undefined
        : maxPositionSizeByMargin ?? undefined,
    moneyPrecision: input.moneyPrecision ?? 2,
    rewardRounding: "down",
  });
  return {
    info, warnings, side, accountSize, riskUnit, stopValid, targetValid, tickSize, stopDistance,
    targetDistance, unitCosts, commissionPerLot, marginPerLot, maxPositionSizeByMargin, sizing,
  };
}

/** Alias with a descriptive name for callers that are not tied to the old API. */
export function calculateMt5PositionSizer(
  input: Mt5PositionSizerInput,
): Mt5PositionRiskMetrics {
  return computeMt5PositionRiskMetrics(input);
}

/**
 * Position Sizer-compatible MT5 calculation.
 *
 * The adapter translates MT5's tick/contract metadata into the common
 * price-unit representation and delegates the arithmetic to
 * `positionSizing.ts`.  This keeps commission, volume-step, and rounding
 * behavior identical for every consumer.
 */
export function computeMt5PositionRiskMetrics(
  input: Mt5PositionSizerInput & {
    /** Backward-compatible legacy field. */
    riskPct?: number;
  },
): Mt5PositionRiskMetrics {
  const {
    info, warnings, side, accountSize, riskUnit, stopValid, targetValid, tickSize, stopDistance,
    targetDistance, unitCosts, commissionPerLot, marginPerLot, maxPositionSizeByMargin, sizing,
  } = preparePositionSizing(input);
  let positionSize = sizing.volume;
  // The old web ticket displayed the broker minimum while a stop was still
  // being entered. Keep that affordance, but make the missing-stop warning
  // explicit so it cannot be mistaken for a risk-safe size.
  if (
    !stopValid &&
    input.fallbackToMinimumWithoutStop !== false &&
    !input.volumeOverride
  ) {
    positionSize = normalizePositionVolume(
      positiveNumber(info.minLot, DEFAULT_MIN_LOT),
      info,
    );
  }
  const lossPerLot = stopValid
    ? stopDistance * unitCosts.lossPerPriceUnit + sizing.roundTripCommission
    : 0;
  const validTargetForReward =
    stopValid &&
    targetDistance > 0 &&
    !warnings.includes("TAKE_PROFIT_WRONG_SIDE");
  const rewardPerLot = validTargetForReward
    ? targetDistance * unitCosts.profitPerPriceUnit - sizing.roundTripCommission
    : 0;
  const actualRisk = stopValid
    ? roundMoney(positionSize * lossPerLot, input.moneyPrecision ?? 2)
    : 0;
  const grossRewardAmount = validTargetForReward
    ? roundMoneyDown(
        positionSize * targetDistance * unitCosts.profitPerPriceUnit,
        input.moneyPrecision ?? 2,
      )
    : 0;
  const rewardAmount = validTargetForReward
    ? roundMoneyDownSigned(positionSize * rewardPerLot, input.moneyPrecision ?? 2)
    : 0;
  const riskPct = accountSize > 0 ? (actualRisk / accountSize) * 100 : 0;
  const marginCapped =
    sizing.marginCapped && input.capByMargin !== false;
  const allWarnings = uniqueWarnings([
    ...warnings,
    ...sizing.warnings,
    ...(marginCapped ? ["MARGIN_VOLUME_CAPPED"] : []),
  ]);
  return {
    positionSize,
    riskPct,
    riskAmount: actualRisk,
    rewardAmount,
    riskReward: actualRisk > 0 ? rewardAmount / actualRisk : 0,
    accountSize,
    riskUnit,
    // `riskMoney` mirrors the Position Sizer input field; `riskAmount` above
    // is the actual post-step result after broker normalization.
    riskMoney: stopValid ? sizing.targetRisk : 0,
    targetRisk: sizing.targetRisk,
    rawPositionSize: sizing.rawVolume,
    stopTicks: stopValid ? Math.max(0, Math.round(stopDistance / tickSize)) : 0,
    targetTicks: targetValid
      ? Math.max(0, Math.round(targetDistance / tickSize))
      : 0,
    stopDistance,
    targetDistance,
    lossTickValue: unitCosts.lossTickValue,
    profitTickValue: unitCosts.profitTickValue,
    lossPerPriceUnit: unitCosts.lossPerPriceUnit,
    profitPerPriceUnit: unitCosts.profitPerPriceUnit,
    lossPerLot,
    rewardPerLot,
    commissionPerLot,
    commissionRoundTrip: sizing.roundTripCommission,
    grossRewardAmount,
    marginPerLot,
    positionMargin: marginPerLot * positionSize,
    maxPositionSizeByMargin,
    marginCapped,
    minVolumeApplied: sizing.minVolumeApplied,
    maxVolumeApplied: sizing.maxVolumeApplied,
    side,
    warnings: allWarnings,
  };
}

function uniqueWarnings(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

// Keep this import used in generated declaration output when consumers narrow
// the result to the common engine's shape.
export type CommonPositionSizingResult = PositionSizingResult;
export type { RiskMode };
