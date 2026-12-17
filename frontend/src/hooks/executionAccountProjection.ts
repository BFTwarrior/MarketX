import { getExecutionAccountState } from "@/services/api/resources/executionApi";

type ExecutionAccountState = Awaited<ReturnType<typeof getExecutionAccountState>>;

export function projectExecutionAccountState(state: ExecutionAccountState) {
  const positions = state.positions.map((position) => ({
    ticket: position.brokerPositionId,
    symbol: position.canonicalSymbol,
    brokerSymbol: position.venueSymbol,
    side: position.side === "buy" ? ("long" as const) : ("short" as const),
    volume: wireNumber(position.quantity),
    openPrice: wireNumber(position.openPrice),
    currentPrice: wireNumber(position.currentPrice),
    ...(position.stopLoss != null ? { sl: wireNumber(position.stopLoss) } : {}),
    ...(position.takeProfit != null ? { tp: wireNumber(position.takeProfit) } : {}),
    profit: wireNumber(position.profit),
    swap: wireNumber(position.swap),
    commission: wireNumber(position.commission),
    magic: position.magic,
    comment: position.comment,
    openedAt: position.openedAtMs,
    updatedAt: position.observedAtMs,
  }));
  const pendingOrders = state.pendingOrders.map((order) => ({
    ticket: order.brokerOrderId,
    symbol: order.canonicalSymbol,
    brokerSymbol: order.venueSymbol,
    side: order.side,
    type: order.kind,
    volume: wireNumber(order.quantity),
    price: wireNumber(order.price),
    ...(order.stopLoss != null ? { sl: wireNumber(order.stopLoss) } : {}),
    ...(order.takeProfit != null ? { tp: wireNumber(order.takeProfit) } : {}),
    magic: order.magic,
    comment: order.comment,
    createdAt: order.createdAtMs,
    updatedAt: order.observedAtMs,
  }));
  return { positions, pendingOrders };
}

function wireNumber(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}
