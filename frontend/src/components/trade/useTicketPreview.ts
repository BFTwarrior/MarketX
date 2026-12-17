"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import { getOrderTicketCopy } from "@/i18n/tradeWorkspaceCopy";
import {
  priceAtom, equityAtom, placeOrderAtom, closeAllAtom, orderPrefillAtom, positionsAtom,
  activeSimAccountAtom, tradeSymbolAtom,
} from "@/store/tradeStore";
import {
  closeAllMt5Atom, executionModeAtom, mt5AccountAtom, mt5RequireConfirmationAtom,
  mt5RiskSnapshotAtom, mt5StatusAtom, mt5ExecutionBlockReasonAtom, mt5SymbolInfoAtom,
  placeMt5OrderAtom,
} from "@/store/mt5Store";
import { useAtomValue, useSetAtom } from "jotai";
import { symbolAtom } from "@/store/chartStore";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { useQuote } from "@/hooks/useQuote";
import { getDefaultMt5SymbolInfo } from "@/services/mt5/symbolMapping";
import { computeMt5PositionRiskMetrics, normalizePositionVolume } from "@/services/positionLotSizing";
import {
  getTicketPreview, getTicketPriceIssue, parseTicketNumber, positiveTicketNumber,
  ticketLotOverride,
} from "./tradeTicketMath";
import type {
  Mt5AccountSnapshot, Mt5CloseAllRequest, Mt5OrderRequest, Mt5SymbolInfo, Mt5RiskSnapshot,
} from "@/types/mt5";
import { useReplayTrading } from "@/store/replayTradingClientStore";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { selectedExecutionAccountAtom } from "@/store/executionRegistryStore";
import { useOrderTicketDraft } from "./useOrderTicketDraft";

export function useTicketPreview() {
  const { language } = useI18n();
  const copy = getOrderTicketCopy(language);
  const symbol = useAtomValue(symbolAtom);
  const price = useAtomValue(priceAtom);
  const equity = useAtomValue(equityAtom);
  const quotedSymbol = useAtomValue(tradeSymbolAtom);
  const positions = useAtomValue(positionsAtom);
  const simulatorAccount = useAtomValue(activeSimAccountAtom);
  const orderPrefill = useAtomValue(orderPrefillAtom);
  const place = useSetAtom(placeOrderAtom);
  const closeAll = useSetAtom(closeAllAtom);
  const executionMode = useAtomValue(executionModeAtom);
  const mt5Status = useAtomValue(mt5StatusAtom);
  const mt5Block = useAtomValue(mt5ExecutionBlockReasonAtom);
  const mt5SymbolInfo = useAtomValue(mt5SymbolInfoAtom);
  const mt5Account = useAtomValue(mt5AccountAtom);
  const mt5RiskSnapshot = useAtomValue(mt5RiskSnapshotAtom);
  const selectedExecutionAccount = useAtomValue(selectedExecutionAccountAtom);
  const requireMt5Confirmation = useAtomValue(mt5RequireConfirmationAtom);
  const placeMt5 = useSetAtom(placeMt5OrderAtom);
  const closeAllMt5 = useSetAtom(closeAllMt5Atom);
  const replayTrading = useReplayTrading();
  const isolatedReplay = Boolean(useReplayClientProjection().snapshot);
  const replayMode = replayTrading.active && executionMode === "simulator";
  const replayPreparing = isolatedReplay && !replayMode;
  const simulatorPrice = replayMode ? replayTrading.price : price;
  const simulatorEquity = replayMode
    ? replayTrading.account?.equity ?? equity
    : equity;
  const quote = useQuote(symbol);
  const currentSymbol = getMarketSymbol(symbol);
  const prec = currentSymbol?.pricePrecision ?? 2;
  const activeSymbolInfo = mt5SymbolInfo[symbol];
  const fallbackSymbolInfo = getDefaultMt5SymbolInfo(symbol);
  const sizingSymbolInfo = activeSymbolInfo ?? {
    ...fallbackSymbolInfo, tickSize: currentSymbol?.tickSize ?? fallbackSymbolInfo.tickSize,
  };
  const draft = useOrderTicketDraft({
    executionMode, accountId: selectedExecutionAccount?.id ?? mt5Account?.accountId,
    prec, orderPrefill,
  });
  const { type, entry, sl, tp, risk, riskUnit, plannedSide, sizeMode, quantity,
    mt5Lot, mt5LotMode, sourceDrawingId } = draft;
  const [simCloseContext, setSimCloseContext] = useState<string | null>(null);
  const [pendingLive, setPendingLive] = useState<
    | { context: string; kind: "order"; order: Mt5OrderRequest }
    | { context: string; kind: "closeAll"; request: Mt5CloseAllRequest }
    | null
  >(null);

  const isMt5 = executionMode === "mt5";
  const quoteInScope = replayMode ? replayTrading.symbol === symbol : quotedSymbol === symbol;
  const baseDraft = { side: plannedSide, type, entry, stopLoss: sl, takeProfit: tp };
  const simPreview = getTicketPreview({
    ...baseDraft, marketPrice: quoteInScope ? simulatorPrice : 0,
    equity: simulatorEquity, sizeMode, quantity, risk,
  });
  const mt5Ready = isMt5 && !isolatedReplay && !mt5Block && mt5Status === "connected" &&
    mt5Account?.tradeAllowed === true && currentSymbol?.provider === "mt5" && Boolean(mt5SymbolInfo[symbol]);
  // Never carry a confirmation forward to a different execution destination.
  const liveContext = mt5Ready ? JSON.stringify([
    selectedExecutionAccount?.id, selectedExecutionAccount?.connectionRevision,
    mt5Account?.accountId, symbol, mt5SymbolInfo[symbol]?.brokerSymbol,
  ]) : null;
  const closeContext = JSON.stringify([executionMode, replayTrading.sessionId, simulatorAccount?.id, symbol]);
  const confirmSimClose = simCloseContext === closeContext;
  useEffect(() => {
    setPendingLive((pending) => pending?.context === liveContext ? pending : null);
  }, [liveContext]);
  useEffect(() => {
    setSimCloseContext((pending) => pending === closeContext ? pending : null);
  }, [closeContext]);
  const mt5Reference = (plannedSide === "long" ? quote?.ask : quote?.bid) ?? 0;
  const mt5PriceIssue = getTicketPriceIssue({ ...baseDraft, marketPrice: mt5Reference });

  const metrics = getMt5TicketMetrics(draft, {
    equity, mt5Account, mt5RiskSnapshot, sizingSymbolInfo, quote, mt5Reference,
  });
  const tradeMode = activeSymbolInfo?.tradeMode;
  const sideAllowed = tradeMode !== "disabled" &&
    !(plannedSide === "long" && tradeMode === "shortOnly") &&
    !(plannedSide === "short" && tradeMode === "longOnly");
  const mt5Volume = normalizePositionVolume(metrics.positionSize, sizingSymbolInfo);
  const issue: keyof typeof copy | null = replayPreparing ? "replayPreparing"
    : isMt5 ? getMt5TicketIssue(draft, mt5Volume, metrics.warnings, mt5PriceIssue,
      mt5Ready && sideAllowed && mt5RiskSnapshot?.canTrade !== false) : simPreview.issue;

  return {
    copy, symbol, positions, place, closeAll, mt5SymbolInfo, mt5Account,
    selectedExecutionAccount, requireMt5Confirmation, placeMt5, closeAllMt5, replayTrading,
    replayMode, replayPreparing, simulatorPrice, currentSymbol, prec, activeSymbolInfo,
    sizingSymbolInfo, draft, type, entry, sl, tp, risk, plannedSide, sizeMode,
    sourceDrawingId, setSimCloseContext, pendingLive, setPendingLive, isMt5, quoteInScope,
    simPreview, liveContext, closeContext, confirmSimClose, mt5Reference, metrics, mt5Volume,
    issue, mt5Ready,
  };
}

function getMt5TicketIssue(
  draft: ReturnType<typeof useOrderTicketDraft>, volume: number, warnings: readonly string[],
  priceIssue: ReturnType<typeof getTicketPriceIssue>, ready: boolean,
) {
  if (!ready) return "mt5Blocked";
  if (priceIssue) return priceIssue;
  if (warnings.includes("STOP_LOSS_TOO_CLOSE") || warnings.includes("TAKE_PROFIT_TOO_CLOSE")) return "mt5StopsTooClose";
  const commission = draft.commission.trim();
  if (commission && positiveTicketNumber(commission) === undefined && !/^0+(?:\.0+)?$/.test(commission)) {
    return "mt5CommissionInvalid";
  }
  if (draft.mt5LotMode === "auto") {
    const risk = positiveTicketNumber(draft.risk);
    if (!draft.sl.trim()) return "stopRequired";
    if (risk === undefined || (draft.riskUnit === "%" && risk > 100)) return "mt5RiskInvalid";
    if (warnings.includes("MIN_VOLUME_INCREASED_RISK")) return "mt5MinimumRisk";
  } else {
    const requested = positiveTicketNumber(draft.mt5Lot);
    if (requested === undefined || Math.abs(requested - volume) > requested * 1e-10) return "mt5VolumeInvalid";
  }
  return volume > 0 ? null : "quantityInvalid";
}

function getMt5TicketMetrics(draft: ReturnType<typeof useOrderTicketDraft>, {
  equity, mt5Account, mt5RiskSnapshot, sizingSymbolInfo, quote, mt5Reference,
}: {
  equity: number;
  mt5Account: Mt5AccountSnapshot | null;
  mt5RiskSnapshot: Mt5RiskSnapshot | null;
  sizingSymbolInfo: Mt5SymbolInfo;
  quote: ReturnType<typeof useQuote>;
  mt5Reference: number;
}) {
  return computeMt5PositionRiskMetrics({
    side: draft.plannedSide,
    entryPrice: draft.type === "market" ? mt5Reference : parseTicketNumber(draft.entry),
    stopPrice: parseTicketNumber(draft.sl),
    targetPrice: parseTicketNumber(draft.tp),
    riskValue: positiveTicketNumber(draft.risk) ?? 0,
    fallbackToMinimumWithoutStop: false,
    riskUnit: draft.riskUnit,
    accountBasis: draft.accountBasis,
    existingRiskMoney: mt5RiskSnapshot?.openRiskAtStops,
    balance: mt5Account?.balance,
    equity: mt5Account?.equity ?? equity,
    freeMargin: mt5Account?.freeMargin,
    leverage: mt5Account?.leverage,
    accountCurrency: mt5Account?.currency,
    commission: parseTicketNumber(draft.commission),
    commissionType: draft.commissionType,
    bidPrice: quote?.bid,
    askPrice: quote?.ask,
    symbolInfo: sizingSymbolInfo,
    volumeOverride: ticketLotOverride(draft.mt5LotMode, draft.mt5Lot),
  });
}
