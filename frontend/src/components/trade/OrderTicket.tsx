"use client";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import { getOrderTicketCopy } from "@/i18n/tradeWorkspaceCopy";
import {
  priceAtom,
  equityAtom,
  placeOrderAtom,
  closeAllAtom,
  orderPrefillAtom,
  type OrderPrefillState,
  positionsAtom,
  activeSimAccountAtom,
  tradeSymbolAtom,
} from "@/store/tradeStore";
import {
  closeAllMt5Atom,
  executionModeAtom,
  mt5AccountAtom,
  mt5RequireConfirmationAtom,
  mt5RiskSnapshotAtom,
  mt5StatusAtom,
  mt5ExecutionBlockReasonAtom,
  mt5SymbolInfoAtom,
  placeMt5OrderAtom,
} from "@/store/mt5Store";
import { useAtomValue, useSetAtom } from "jotai";
import { symbolAtom } from "@/store/chartStore";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { useQuote } from "@/hooks/useQuote";
import { getDefaultMt5SymbolInfo } from "@/services/mt5/symbolMapping";
import {
  computeMt5PositionRiskMetrics,
  formatPositionVolume,
  normalizePositionVolume,
  type Mt5AccountBasis,
  type Mt5CommissionType,
} from "@/services/positionLotSizing";
import {
  formatTicketRatio,
  getTicketPreview,
  getTicketPriceIssue,
  parseTicketNumber,
  positiveTicketNumber,
  ticketLotOverride,
  type TicketLotMode,
} from "./tradeTicketMath";
import {
  makeClientCommandId,
  normalizeOrderSide,
} from "@/services/execution/identifiers";
import { fmtMoney, fmtPrice } from "@/utils/format";
import { on } from "@/utils/bus";
import type { OrderPrefill, OrderType, Side } from "@/types";
import type {
  ExecutionMode, Mt5AccountSnapshot, Mt5CloseAllRequest, Mt5OrderRequest,
  Mt5SymbolInfo, Mt5RiskSnapshot,
} from "@/types/mt5";
import { LiveOrderConfirmDialog } from "./LiveOrderConfirmDialog";
import { useReplayTrading } from "@/store/replayTradingClientStore";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { selectedExecutionAccountAtom } from "@/store/executionRegistryStore";
import { getExecutionPropRisk } from "@/services/api/resources/executionApi";
import {
  defaultOrderRiskPercent,
  PROP_ACCOUNT_DEFAULT_RISK_PERCENT,
  STANDARD_ACCOUNT_DEFAULT_RISK_PERCENT,
} from "@/services/execution/orderRiskDefaults";

const ORDER_TYPES: OrderType[] = ["market", "limit", "stop"];

function formatRiskPercent(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(4)));
}

/** Desktop order ticket. Selecting a side only edits the draft. */
export function OrderTicket() {
  return <OrderTicketView {...useOrderTicket()} />;
}

function useOrderTicket() {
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

  const buildMt5Order = (info: Mt5SymbolInfo): Mt5OrderRequest => ({
    clientOrderId: makeClientCommandId(),
    chartSymbol: symbol,
    brokerSymbol: info.brokerSymbol,
    side: normalizeOrderSide(plannedSide),
    type,
    volume: mt5Volume,
    price: type === "market" ? undefined : parseTicketNumber(entry),
    marketPrice: type === "market" ? mt5Reference : undefined,
    sl: parseTicketNumber(sl),
    tp: parseTicketNumber(tp),
    comment: "SMC terminal",
    ...(sourceDrawingId ? { drawingId: sourceDrawingId } : {}),
  });

  const submit = () => {
    if (issue || pendingLive) return;
    if (isMt5) {
      if (!liveContext || !activeSymbolInfo) return;
      const order = buildMt5Order(activeSymbolInfo);
      if (requireMt5Confirmation) {
        setPendingLive({ context: liveContext, kind: "order", order });
      } else placeMt5(order);
      return;
    }
    if (simPreview.quantity === null) return;
    const order = {
      symbol, side: plannedSide, type,
      price: type === "market" ? undefined : simPreview.entry ?? undefined,
      stopLoss: parseTicketNumber(sl), takeProfit: parseTicketNumber(tp),
      riskPct: sizeMode === "auto" ? parseTicketNumber(risk) : 0,
      quantity: simPreview.quantity,
    };
    if (replayMode) void replayTrading.place(order, simPreview.quantity);
    else place(order);
  };

  const canCloseAll = !replayPreparing && (isMt5 ? mt5Ready : replayMode
    ? replayTrading.positions.some((position) => Math.abs(position.netQuantity) > 1e-12)
    : quoteInScope && simulatorPrice > 0 && positions.some((position) => position.status === "open") &&
      positions.every((position) => position.status !== "open" || position.symbol === symbol));

  const requestCloseAll = () => {
    if (!canCloseAll || pendingLive) return;
    if (!isMt5) {
      setSimCloseContext(closeContext);
      return;
    }
    const info = mt5SymbolInfo[symbol];
    if (!liveContext || !info) return;
    const request: Mt5CloseAllRequest = {
      clientOrderId: makeClientCommandId("exec_close_all"),
      chartSymbol: symbol,
      brokerSymbol: info.brokerSymbol,
    };
    setPendingLive({ context: liveContext, kind: "closeAll", request });
  };

  const liveOrderValid = pendingLive?.kind !== "order" || (
    !issue && pendingLive.order.side === normalizeOrderSide(plannedSide) &&
    pendingLive.order.type === type &&
    pendingLive.order.price === (type === "market" ? undefined : parseTicketNumber(entry)) &&
    pendingLive.order.sl === parseTicketNumber(sl) && pendingLive.order.tp === parseTicketNumber(tp) &&
    pendingLive.order.volume <= mt5Volume + pendingLive.order.volume * 1e-10
  );
  const confirmLive = () => {
    if (!pendingLive || pendingLive.context !== liveContext || !liveOrderValid) return;
    if (pendingLive.kind === "order") {
      const order = pendingLive.order;
      placeMt5(order.type === "market" ? { ...order, marketPrice: mt5Reference } : order);
    } else closeAllMt5(pendingLive.request);
    setPendingLive(null);
  };
  const referencePrice = isMt5 ? mt5Reference : quoteInScope ? simulatorPrice : 0;
  const unit = currentSymbol?.base;
  const quoteCurrency = currentSymbol?.quote;
  const canEstimateMt5 = isMt5 && !issue && Boolean(mt5Account?.currency);
  const accountName = isMt5
    ? selectedExecutionAccount?.label ?? copy.mt5Unavailable
    : replayMode ? copy.replayAccount : copy.simAccount;
  const sideLabel = plannedSide === "long" ? copy.buy : copy.sell;

  return {
    copy, draft, isMt5, issue, metrics, mt5Volume, mt5Account, sizingSymbolInfo,
    symbol, prec, referencePrice, accountName, unit, quoteCurrency, canEstimateMt5, simPreview,
    sideLabel, requireMt5Confirmation, submit, canCloseAll, confirmSimClose,
    requestCloseAll, cancelClose: () => setSimCloseContext(null), confirmClose: () => {
      setSimCloseContext(null);
      if (!canCloseAll || !confirmSimClose) return;
      if (replayMode) void replayTrading.closeAll();
      else closeAll();
    },
    pendingLive: pendingLive?.context === liveContext ? pendingLive : null,
    cancelLive: () => setPendingLive(null), confirmLive, liveOrderValid,
  };
}

function useOrderTicketDraft({ executionMode, accountId, prec, orderPrefill }: {
  executionMode: ExecutionMode;
  accountId?: string;
  prec: number;
  orderPrefill: OrderPrefillState | null;
}) {
  const initialDefaultRisk =
    executionMode === "mt5"
      ? PROP_ACCOUNT_DEFAULT_RISK_PERCENT
      : STANDARD_ACCOUNT_DEFAULT_RISK_PERCENT;

  const [type, setType] = useState<OrderType>("market");
  const [entry, setEntry] = useState("");
  const [sl, setSl] = useState("");
  const [tp, setTp] = useState("");
  const [risk, setRisk] = useState(() => formatRiskPercent(initialDefaultRisk));
  const riskSourceRef = useRef<"default" | "explicit">("default");
  const activeDefaultRiskRef = useRef(initialDefaultRisk);
  const [riskUnit, setRiskUnit] = useState<"%" | "amount">("%");
  const [accountBasis, setAccountBasis] = useState<Mt5AccountBasis>("equity");
  const [commission, setCommission] = useState("");
  const [commissionType, setCommissionType] =
    useState<Mt5CommissionType>("currency");
  const [plannedSide, setPlannedSide] = useState<Side>("long");
  const [sizeMode, setSizeMode] = useState<TicketLotMode>("manual");
  const [quantity, setQuantity] = useState("");
  const [sourceDrawingId, setSourceDrawingId] = useState<string | null>(null);
  const [mt5Lot, setMt5Lot] = useState("");
  const [mt5LotMode, setMt5LotMode] = useState<TicketLotMode>("auto");
  // Side shortcuts change only the draft, never submit it.
  useEffect(() => {
    const offB = on("trade:buy", () => setPlannedSide("long"));
    const offS = on("trade:sell", () => setPlannedSide("short"));
    return () => {
      offB();
      offS();
    };
  }, []);

  const formatTicketNumber = (value: number) => fmtPrice(value, prec);
  useEffect(() => {
    let active = true;
    const failSafeDefault =
      executionMode === "mt5"
        ? PROP_ACCOUNT_DEFAULT_RISK_PERCENT
        : STANDARD_ACCOUNT_DEFAULT_RISK_PERCENT;

    riskSourceRef.current = "default";
    activeDefaultRiskRef.current = failSafeDefault;
    setRiskUnit("%");
    setRisk(formatRiskPercent(failSafeDefault));
    if (executionMode !== "mt5" || !accountId) {
      return () => {
        active = false;
      };
    }

    const refreshAccountDefault = () => {
      void getExecutionPropRisk(accountId)
        .then((guard) => {
          if (!active) return;
          const nextDefault = defaultOrderRiskPercent(Boolean(guard.assignment));
          activeDefaultRiskRef.current = nextDefault;
          if (riskSourceRef.current === "default") {
            setRisk(formatRiskPercent(nextDefault));
          }
        })
        .catch(() => {
          // Unknown classification remains on the conservative 0.1% default.
        });
    };
    refreshAccountDefault();
    const timer = window.setInterval(refreshAccountDefault, 5_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [executionMode, accountId]);

  const applyPrefill = (prefill: OrderPrefill) => {
    if (prefill.side) setPlannedSide(prefill.side);
    setSourceDrawingId(
      prefill.source === "position-drawing" ? prefill.drawingId ?? null : null,
    );
    if (prefill.type) setType(prefill.type);
    if (prefill.price != null) setEntry(formatTicketNumber(prefill.price));
    if (prefill.stopLoss != null) setSl(formatTicketNumber(prefill.stopLoss));
    if (prefill.takeProfit != null) setTp(formatTicketNumber(prefill.takeProfit));
    if (prefill.riskPct != null) {
      setRiskUnit("%");
      riskSourceRef.current = prefill.riskPctIsDefault
        ? "default"
        : "explicit";
      setRisk(
        formatRiskPercent(
          prefill.riskPctIsDefault
            ? activeDefaultRiskRef.current
            : prefill.riskPct,
        ),
      );
    }
    if (prefill.quantity != null && Number.isFinite(prefill.quantity)) {
      setSizeMode("manual");
      setQuantity(String(prefill.quantity));
      setMt5LotMode("manual");
      setMt5Lot(String(prefill.quantity));
    } else if (prefill.source === "position-drawing") {
      setSizeMode("auto");
      setQuantity("");
      setMt5LotMode("auto");
      setMt5Lot("");
    }
  };
  // Pre-fill the ticket from persistent atoms. This path also works when the
  // Trade tab was not mounted yet; the producer can switch to the Trade tab
  // after setting the atom and the newly mounted ticket still receives data.
  useEffect(() => {
    if (orderPrefill) applyPrefill(orderPrefill);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderPrefill?.version]);

  // Backward-compatible event-bus prefill for older chart/menu callers.
  useEffect(() => {
    const off = on("trade:prefill", (detail) => {
      applyPrefill(detail as OrderPrefill);
    });
    return off;
  });

  return {
    type, setType, entry, setEntry, sl, setSl, tp, setTp, risk,
    setRisk: (value: string) => { riskSourceRef.current = "explicit"; setRisk(value); },
    riskUnit, setRiskUnit: (value: "%" | "amount") => { riskSourceRef.current = "explicit"; setRiskUnit(value); },
    accountBasis, setAccountBasis, commission, setCommission, commissionType, setCommissionType,
    plannedSide, setPlannedSide, sizeMode, setSizeMode, quantity, setQuantity,
    sourceDrawingId, mt5Lot, setMt5Lot, mt5LotMode, setMt5LotMode,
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

function OrderTicketView({
  copy, draft, isMt5, issue, metrics, mt5Volume, mt5Account, sizingSymbolInfo,
  symbol, prec, referencePrice, accountName, unit, quoteCurrency, canEstimateMt5, simPreview,
  sideLabel, requireMt5Confirmation, submit, canCloseAll, confirmSimClose,
  requestCloseAll, cancelClose, confirmClose, pendingLive, cancelLive, confirmLive, liveOrderValid,
}: ReturnType<typeof useOrderTicket>) {
  const { type, setType, entry, setEntry, sl, setSl, tp, setTp, risk, setRisk,
    riskUnit, setRiskUnit, accountBasis, setAccountBasis, commission, setCommission,
    commissionType, setCommissionType, plannedSide, setPlannedSide, sizeMode, setSizeMode,
    quantity, setQuantity, mt5Lot, setMt5Lot, mt5LotMode, setMt5LotMode } = draft;
  return (
    <section data-order-ticket className="flex h-full min-h-0 flex-col overflow-y-auto">
      <header data-ticket-header>
        <div><h2>{copy.title}</h2><span>{accountName}</span></div>
        <div><strong>{symbol}</strong><span>{referencePrice > 0 ? fmtPrice(referencePrice, prec) : "—"}</span></div>
      </header>
      <div data-ticket-form>
        <div data-ticket-side role="group" aria-label={copy.direction}>
          {(["long", "short"] as const).map((side) => (
            <button key={side} type="button" data-side={side} aria-pressed={side === plannedSide} onClick={() => setPlannedSide(side)}>
              {side === "long" ? copy.buy : copy.sell}
            </button>
          ))}
        </div>
        <div data-ticket-types role="group" aria-label={copy.types}>
          {ORDER_TYPES.map((orderType) => (
            <button key={orderType} type="button" aria-pressed={type === orderType} onClick={() => setType(orderType)}>
              {copy[orderType]}
            </button>
          ))}
        </div>
        <p data-ticket-note>{copy[type === "market" ? "marketNote" : isMt5 ? type === "limit" ? "limitNote" : "stopNote" : "simTriggerNote"]}</p>
        {type !== "market" && (
          <TradeInput label={type === "limit" ? copy.limitPrice : copy.triggerPrice}
            value={entry} onChange={setEntry} placeholder={referencePrice > 0 ? fmtPrice(referencePrice, prec) : undefined} />
        )}
        {isMt5 ? (
          <div data-ticket-grid>
            <InlineSelect label={copy.lotMode} value={mt5LotMode} onChange={(value) => {
              if (value === "manual" && !mt5Lot) setMt5Lot(formatPositionVolume(metrics.positionSize, sizingSymbolInfo));
              setMt5LotMode(value as TicketLotMode);
            }} options={[{ value: "auto", label: copy.automatic }, { value: "manual", label: copy.manual }]} />
            <TradeInput label={mt5LotMode === "auto" ? copy.calculatedLot : copy.manualLot}
              value={mt5LotMode === "auto" && !issue ? formatPositionVolume(mt5Volume, sizingSymbolInfo)
                : mt5LotMode === "manual" ? mt5Lot : ""}
              onChange={setMt5Lot} readOnly={mt5LotMode === "auto"} />
          </div>
        ) : (
          <div data-ticket-grid>
            <InlineSelect label={copy.sizeMode} value={sizeMode} onChange={(value) => setSizeMode(value as TicketLotMode)}
              options={[{ value: "manual", label: copy.manualSize }, { value: "auto", label: copy.riskSize }]} />
            {sizeMode === "manual" ? <TradeInput label={unit ? copy.quantity + " (" + unit + ")" : copy.quantity}
              value={quantity} onChange={setQuantity} /> : <TradeInput label={copy.riskPercent} value={risk}
              onChange={setRisk} />}
          </div>
        )}
        <fieldset data-ticket-protection>
          <legend>{copy.protection} <small>{copy.optional}</small></legend>
          <div data-ticket-grid>
            <TradeInput label={copy.stopLoss} value={sl} onChange={setSl} />
            <TradeInput label={copy.takeProfit} value={tp} onChange={setTp} />
          </div>
        </fieldset>
        {isMt5 && <div data-ticket-grid>
          <TradeInput label={riskUnit === "%" ? copy.riskPercent : copy.riskAmount} value={risk} onChange={setRisk} />
          <InlineSelect label={copy.riskUnit} value={riskUnit} onChange={(value) => setRiskUnit(value as "%" | "amount")} options={[{ value: "%", label: "%" }, { value: "amount", label: copy.money }]} />
          <InlineSelect label={copy.accountBasis} value={accountBasis} onChange={(value) => setAccountBasis(value as Mt5AccountBasis)}
            options={[{ value: "equity", label: copy.equity }, { value: "balance", label: copy.balance }, { value: "balanceMinusRisk", label: copy.balanceRisk }]} />
          <TradeInput label={copy.commission} value={commission} onChange={setCommission} />
          <InlineSelect label={copy.commissionType} value={commissionType} onChange={(value) => setCommissionType(value as Mt5CommissionType)}
            options={[{ value: "currency", label: mt5Account?.currency ?? copy.currency }, { value: "percent", label: copy.percent }]} />
        </div>}
        <section data-ticket-preview aria-label={copy.preview}>
          <h3>{copy.preview}</h3>
          <dl>
            <Metric label={copy.reference} value={referencePrice > 0 ? fmtPrice(referencePrice, prec) : "—"} />
            <Metric label={copy.estimatedSize} value={isMt5 && !issue ? formatPositionVolume(mt5Volume, sizingSymbolInfo) + " " + copy.mt5Lot
              : simPreview.quantity !== null && !isMt5 ? String(Number(simPreview.quantity.toPrecision(8))) + (unit ? " " + unit : "") : "—"} />
            {!isMt5 && <Metric label={copy.notional} value={ticketMoney(simPreview.notional, quoteCurrency)} />}
            <Metric label={copy.risk} value={isMt5 ? ticketMoney(canEstimateMt5 && sl.trim() ? metrics.riskAmount : null, mt5Account?.currency)
              : ticketMoney(simPreview.risk, quoteCurrency)} />
            <Metric label={copy.reward} value={isMt5 ? ticketMoney(canEstimateMt5 && sl.trim() && tp.trim() ? metrics.rewardAmount : null, mt5Account?.currency)
              : ticketMoney(simPreview.reward, quoteCurrency)} />
            <Metric label={copy.ratio} value={formatTicketRatio((isMt5
              ? canEstimateMt5 && sl.trim() && tp.trim() ? metrics.riskReward : null : simPreview.ratio) ?? 0)} />
          </dl>
          {(!sl.trim() || !isMt5) && <p data-ticket-note>{!sl.trim() ? copy.noStop : copy.estimateNote}</p>}
        </section>
        {issue && <p data-ticket-note role="status">{copy[issue]}</p>}
        {isMt5 && !issue && metrics.warnings.length > 0 && <p data-ticket-note role="status">{copy.mt5Warning}</p>}
        <button data-ticket-submit data-side={plannedSide} type="button" onClick={submit} disabled={Boolean(issue) || Boolean(pendingLive)}>
          {isMt5 && requireMt5Confirmation ? copy.review + " · " : ""}{sideLabel} · {copy[type]}
        </button>
        <footer data-ticket-footer>
          {confirmSimClose ? <>
            <button type="button" disabled={!canCloseAll} onClick={confirmClose}>{copy.confirmClose}</button>
            <button type="button" onClick={cancelClose}>{copy.cancel}</button>
          </> : <button type="button" disabled={!canCloseAll} onClick={requestCloseAll}>{isMt5 ? copy.closeSymbol : copy.closeAll}</button>}
        </footer>
      </div>
      <LiveOrderConfirmDialog payload={pendingLive} precision={prec} accountName={accountName}
        canConfirm={liveOrderValid} onCancel={cancelLive} onConfirm={confirmLive} />
    </section>
  );
}

function TradeInput({
  label,
  value,
  onChange,
  placeholder,
  readOnly = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  readOnly?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium uppercase text-ink-faint">
        {label}
      </span>
      <input
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        readOnly={readOnly}
        className="h-9 w-full rounded-lg border border-terminal-border-strong bg-terminal-bg px-2.5 text-xs text-ink outline-hidden transition-colors placeholder:text-ink-faint read-only:cursor-default read-only:bg-terminal-panel-2 read-only:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/15"
      />
    </label>
  );
}

function InlineSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium uppercase text-ink-faint">
        {label}
      </span>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 w-full rounded-lg border border-terminal-border-strong bg-terminal-bg px-2 text-xs text-ink outline-hidden transition-colors focus:border-brand focus:ring-2 focus:ring-brand/15"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function ticketMoney(value: number | null, currency?: string): string {
  if (value === null || !Number.isFinite(value)) return "—";
  if (currency === "USD") return fmtMoney(value);
  return fmtPrice(value, 2) + (currency ? " " + currency : "");
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}
