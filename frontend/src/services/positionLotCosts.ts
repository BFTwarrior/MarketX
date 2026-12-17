import { roundMoney } from "./positionSizing";
import {
  type PositionLotSymbolInfo, type Mt5PositionSizerInput, type Mt5PositionSide, rawNumber,
  positiveNumber, nonNegativeNumber, positionTickSize,
} from "./positionLotRules";

interface UnitCosts {
  lossTickValue: number;
  profitTickValue: number;
  lossPerPriceUnit: number;
  profitPerPriceUnit: number;
}

export function resolveAccountSize(input: Mt5PositionSizerInput): number {
  const basis = input.accountBasis ?? "equity";
  const fallback = rawNumber(input.accountSize) ?? 0;
  const balance = rawNumber(input.balance);
  const equity = rawNumber(input.equity);
  let value =
    basis === "balance"
      ? balance ?? equity ?? fallback
      : basis === "balanceMinusRisk"
        ? balance ?? equity ?? fallback
        : equity ?? balance ?? fallback;
  if (basis === "balanceMinusRisk") {
    value -= nonNegativeNumber(input.existingRiskMoney);
  }
  return Math.max(0, value);
}

function normalizeSide(side: Mt5PositionSide | undefined): "long" | "short" | null {
  if (side === "long" || side === "buy") return "long";
  if (side === "short" || side === "sell") return "short";
  return null;
}

export function resolveSide(
  side: Mt5PositionSide | undefined,
  entry: number,
  stop: number | undefined,
): "long" | "short" | null {
  const explicit = normalizeSide(side);
  if (explicit) return explicit;
  if (stop !== undefined && stop < entry) return "long";
  if (stop !== undefined && stop > entry) return "short";
  return null;
}

export function isStopOnCorrectSide(
  side: "long" | "short",
  entry: number,
  stop: number,
): boolean {
  return side === "long" ? stop < entry : stop > entry;
}

export function isTargetOnCorrectSide(
  side: "long" | "short",
  entry: number,
  target: number,
): boolean {
  return side === "long" ? target > entry : target < entry;
}

function normalizeCalcMode(mode: string | number | undefined): string | number | undefined {
  if (typeof mode === "number" && Number.isFinite(mode)) return mode;
  if (typeof mode !== "string") return undefined;
  return mode.toLowerCase().replace(/[\s_-]+/g, "");
}

/** MT5 modes whose tick-value fields are the authoritative unit cost. */
function usesTickValueCalcMode(info: PositionLotSymbolInfo): boolean {
  const mode = normalizeCalcMode(info.calcMode);
  if (typeof mode === "number") {
    // ENUM_SYMBOL_CALC_MODE: FOREX=0, FOREX_NO_LEVERAGE=1, FUTURES=2,
    // EXCH_FUTURES=7, EXCH_FUTURES_FORTS=11.  CFDs/stocks/bonds use
    // tick-size * contract-size instead, as in the upstream EA.
    return [0, 1, 2, 7, 11].includes(mode);
  }
  if (typeof mode === "string") {
    return (
      mode.includes("forex") ||
      mode.includes("future") ||
      mode === "forts"
    );
  }
  // Older bridge payloads only contain tick value. Treat those as Forex-like
  // because tick value is already account-currency-per-tick in MT5, except
  // for symbols whose name clearly identifies a CFD/metal/crypto contract.
  const symbol = `${info.chartSymbol ?? ""} ${info.brokerSymbol ?? ""}`.toUpperCase();
  if (/(XAU|XAG|BTC|ETH|US30|NAS100|SPX500|GER40|UK100)/.test(symbol)) {
    return false;
  }
  return !(positiveNumber(info.contractSize, 0) > 0);
}

/** Future-rate correction is only defined for Forex/Forex-no-leverage. */
function isForexPair(info: PositionLotSymbolInfo): boolean {
  const mode = normalizeCalcMode(info.calcMode);
  if (typeof mode === "number") return mode === 0 || mode === 1;
  if (typeof mode === "string") return mode.includes("forex");
  return usesTickValueCalcMode(info);
}

function conversionRate(
  input: Mt5PositionSizerInput,
  info: PositionLotSymbolInfo,
  kind: "loss" | "profit" | "base" | "margin",
): number {
  const candidates =
    kind === "loss"
      ? [info.lossConversionRate, input.lossConversionRate]
      : kind === "profit"
        ? [info.profitConversionRate, input.profitConversionRate]
        : kind === "base"
          ? [
              info.baseToAccountRate,
              info.profitToAccountRate,
              input.baseToAccountRate,
              input.profitToAccountRate,
            ]
          : [info.marginToAccountRate, input.marginToAccountRate];
  for (const candidate of candidates) {
    if (Number.isFinite(candidate) && Number(candidate) > 0) return Number(candidate);
  }
  return 1;
}

function futureRateFactor(
  input: Mt5PositionSizerInput,
  entry: number,
  future: number | undefined,
  side: "long" | "short" | null,
  info: PositionLotSymbolInfo,
): number {
  if (!future || future <= 0) return 1;
  const account = (input.accountCurrency ?? "").trim().toUpperCase();
  const base = (info.currencyBase ?? "").trim().toUpperCase();
  if (!account || !base || account !== base || !isForexPair(info)) return 1;
  const current =
    side === "long"
      ? rawNumber(input.askPrice) ?? entry
      : rawNumber(input.bidPrice) ?? entry;
  return current > 0 ? current / future : 1;
}

export function resolveUnitCosts(
  input: Mt5PositionSizerInput,
  entry: number,
  stop: number | undefined,
  target: number | undefined,
  side: "long" | "short" | null,
  warnings: string[],
): UnitCosts {
  const info = input.symbolInfo;
  const tickSize = positionTickSize(info);
  // Do not invent a tick value for the MT5 path.  The legacy accessor keeps a
  // small default for chart-prefill callers, but risk sizing must surface a
  // missing broker value instead of silently approving a trade.
  const lossTick =
    rawNumber(info.tickValueLoss) ?? rawNumber(info.tickValue) ?? 0;
  const profitTick =
    rawNumber(info.tickValueProfit) ?? rawNumber(info.tickValue) ?? 0;
  const tickValueMode = usesTickValueCalcMode(info);
  let lossTickValue = lossTick;
  let profitTickValue = profitTick;
  if (tickValueMode) {
    lossTickValue *= futureRateFactor(input, entry, stop, side, info);
    profitTickValue *= futureRateFactor(input, entry, target, side, info);
  } else {
    const contract = positiveNumber(info.contractSize, 0);
    if (contract > 0) {
      lossTickValue = tickSize * contract * conversionRate(input, info, "loss");
      profitTickValue = tickSize * contract * conversionRate(input, info, "profit");
    } else if (lossTickValue <= 0 || profitTickValue <= 0) {
      warnings.push("TICK_VALUE_UNAVAILABLE");
    }
  }
  if (lossTickValue <= 0 || profitTickValue <= 0) {
    warnings.push("TICK_VALUE_UNAVAILABLE");
  }
  return {
    lossTickValue,
    profitTickValue,
    lossPerPriceUnit: tickSize > 0 ? lossTickValue / tickSize : 0,
    profitPerPriceUnit: tickSize > 0 ? profitTickValue / tickSize : 0,
  };
}

export function resolveCommission(
  input: Mt5PositionSizerInput,
  entry: number,
  warnings: string[],
): number {
  const value =
    rawNumber(input.commissionPerLot) ?? rawNumber(input.commission) ?? 0;
  if (value <= 0) return 0;
  if ((input.commissionType ?? "currency") !== "percent") return value;
  const info = input.symbolInfo;
  const contract = positiveNumber(info.contractSize, 0);
  if (contract <= 0) {
    warnings.push("PERCENT_COMMISSION_NEEDS_CONTRACT_SIZE");
    return 0;
  }
  const account = (input.accountCurrency ?? "").trim().toUpperCase();
  const base = (info.currencyBase ?? "").trim().toUpperCase();
  const profit = (info.currencyProfit ?? "").trim().toUpperCase();
  const ask = rawNumber(input.askPrice) ?? entry;
  let contractValue: number;
  if (isForexPair(info) && base && account && base === account) {
    contractValue = contract;
  } else if (profit && account && profit === account) {
    contractValue = contract * Math.max(ask, 0);
  } else {
    contractValue = contract * conversionRate(input, info, "base");
  }
  return roundMoney(Math.max(0, (contractValue * value) / 100), 8);
}

export function resolveMarginPerLot(
  input: Mt5PositionSizerInput,
  entry: number,
  side: "long" | "short" | null,
): number {
  const info = input.symbolInfo;
  const explicit = rawNumber(info.marginMaintenance) ?? rawNumber(info.marginInitial);
  if (explicit !== undefined && explicit > 0) {
    return explicit * conversionRate(input, info, "margin");
  }
  const contract = positiveNumber(info.contractSize, 0);
  const leverage = positiveNumber(
    input.customLeverage ?? input.leverage,
    0,
  );
  if (contract <= 0 || leverage <= 0) return 0;
  const price =
    side === "long"
      ? rawNumber(input.askPrice) ?? entry
      : rawNumber(input.bidPrice) ?? entry;
  const rate = nonNegativeNumber(input.marginRate, 1) || 1;
  return (contract * Math.max(price, 0) * rate * conversionRate(input, info, "margin")) /
    leverage;
}

export function resolveMarginVolumeCap(
  input: Mt5PositionSizerInput,
  marginPerLot: number,
  warnings: string[],
): number | null {
  const explicit = rawNumber(input.maxPositionSizeByMargin);
  if (explicit !== undefined && explicit >= 0) return explicit;
  const freeMargin = rawNumber(input.freeMargin);
  if (freeMargin === undefined || freeMargin < 0 || marginPerLot <= 0) return null;
  const cap = freeMargin / marginPerLot;
  if (!Number.isFinite(cap)) {
    warnings.push("MARGIN_CAP_UNAVAILABLE");
    return null;
  }
  return cap;
}

export function resolveSpread(input: Mt5PositionSizerInput): number {
  const explicit = rawNumber(input.spreadPrice);
  if (explicit !== undefined && explicit >= 0) return explicit;
  const ask = rawNumber(input.askPrice);
  const bid = rawNumber(input.bidPrice);
  if (ask !== undefined && bid !== undefined) return Math.max(0, ask - bid);
  const point = positiveNumber(input.symbolInfo.point, 0);
  const spreadPoints = nonNegativeNumber(input.symbolInfo.spread, 0);
  return point * spreadPoints;
}
