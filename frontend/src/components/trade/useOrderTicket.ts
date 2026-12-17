"use client";

import { parseTicketNumber } from "./tradeTicketMath";
import { makeClientCommandId, normalizeOrderSide } from "@/services/execution/identifiers";
import type { Mt5CloseAllRequest, Mt5OrderRequest, Mt5SymbolInfo } from "@/types/mt5";
import { useTicketPreview } from "./useTicketPreview";

export function useOrderTicket() {
  const {
    copy, symbol, positions, place, closeAll, mt5SymbolInfo, mt5Account,
    selectedExecutionAccount, requireMt5Confirmation, placeMt5, closeAllMt5, replayTrading,
    replayMode, replayPreparing, simulatorPrice, currentSymbol, prec, activeSymbolInfo,
    sizingSymbolInfo, draft, type, entry, sl, tp, risk, plannedSide, sizeMode,
    sourceDrawingId, setSimCloseContext, pendingLive, setPendingLive, isMt5, quoteInScope,
    simPreview, liveContext, closeContext, confirmSimClose, mt5Reference, metrics, mt5Volume,
    issue, mt5Ready,
  } = useTicketPreview();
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
