import type { OrderType, RiskMetrics, Side } from "@/types";

export const EMPTY_RISK_METRICS: RiskMetrics = {
  positionSize: 0,
  riskPct: 0,
  riskAmount: 0,
  rewardAmount: 0,
  riskReward: 0,
};

/**
 * Trade ticket inputs can be prefilled with display-formatted prices such as
 * `62,751.61`. Native `Number()` rejects thousands separators, so every ticket
 * parser must pass through this helper before sending values to risk/order
 * math. Invalid drafts intentionally return `undefined` instead of `NaN`.
 */
export function parseTicketNumber(value: string): number | undefined {
  const normalized = value.trim().replace(/,/g, "");
  if (!normalized) return undefined;
  const numeric = Number(normalized);
  return Number.isFinite(numeric) ? numeric : undefined;
}

export function formatTicketSize(value: number, precision = 4): string {
  return Number.isFinite(value) ? value.toFixed(precision) : "-";
}

export function formatTicketRatio(value: number): string {
  return Number.isFinite(value) && value > 0 ? value.toFixed(2) : "-";
}

export type TicketLotMode = "auto" | "manual";

export function ticketLotOverride(
  mode: TicketLotMode,
  value: string,
): number | undefined {
  return mode === "manual" ? parseTicketNumber(value) : undefined;
}

type TicketDraft = {
  side: Side;
  type: OrderType;
  marketPrice: number;
  equity: number;
  entry: string;
  stopLoss: string;
  takeProfit: string;
  sizeMode: TicketLotMode;
  quantity: string;
  risk: string;
};

export function positiveTicketNumber(value: string): number | undefined {
  if (!/^(?:\d*\.?\d+(?:[eE][+-]?\d+)?|\d{1,3}(?:,\d{3})+(?:\.\d+)?)$/.test(value.trim())) return;
  const numeric = parseTicketNumber(value);
  return numeric !== undefined && numeric > 0 ? numeric : undefined;
}

export function getTicketPriceIssue(draft: Pick<TicketDraft, "side" | "type" | "marketPrice" | "entry" | "stopLoss" | "takeProfit">) {
  const marketPrice = draft.marketPrice;
  const entry = draft.type === "market" ? marketPrice : positiveTicketNumber(draft.entry);
  const stopLoss = positiveTicketNumber(draft.stopLoss);
  const takeProfit = positiveTicketNumber(draft.takeProfit);
  if (!Number.isFinite(marketPrice) || marketPrice <= 0) return "quoteUnavailable";
  if (entry === undefined) return "entryInvalid";
  if (draft.stopLoss.trim() && stopLoss === undefined) return "stopInvalid";
  if (draft.takeProfit.trim() && takeProfit === undefined) return "targetInvalid";
  const sign = draft.side === "long" ? 1 : -1;
  if (stopLoss !== undefined && sign * (entry - stopLoss) <= 0) return "stopDirection";
  if (takeProfit !== undefined && sign * (takeProfit - entry) <= 0) return "targetDirection";
  return null;
}

export function getTicketPreview(draft: TicketDraft) {
  const priceIssue = getTicketPriceIssue(draft);
  const blocked = (issue: NonNullable<typeof priceIssue> | "quantityInvalid" | "stopRequired" | "riskInvalid") =>
    ({ issue, quantity: null, entry: null, risk: null, reward: null, ratio: null, notional: null });
  if (priceIssue) return blocked(priceIssue);

  const entry = draft.type === "market" ? draft.marketPrice : positiveTicketNumber(draft.entry)!;
  const stopLoss = positiveTicketNumber(draft.stopLoss);
  const takeProfit = positiveTicketNumber(draft.takeProfit);
  const stopDistance = stopLoss === undefined ? null : Math.abs(entry - stopLoss);
  const riskPercent = positiveTicketNumber(draft.risk);
  if (draft.sizeMode === "auto" && stopDistance === null) return blocked("stopRequired");
  if (draft.sizeMode === "auto" &&
      (riskPercent === undefined || riskPercent > 100 || !Number.isFinite(draft.equity) || draft.equity <= 0)) {
    return blocked("riskInvalid");
  }
  const quantity = draft.sizeMode === "manual"
    ? positiveTicketNumber(draft.quantity)
    : (draft.equity * riskPercent! / 100) / stopDistance!;
  if (quantity === undefined || !Number.isFinite(quantity) || quantity <= 0) return blocked("quantityInvalid");
  const risk = stopDistance === null ? null : stopDistance * quantity;
  const reward = takeProfit === undefined ? null : Math.abs(takeProfit - entry) * quantity;
  const notional = entry * quantity;
  if (![risk, reward, notional].every((value) => value === null || Number.isFinite(value))) return blocked("quantityInvalid");
  return { issue: null, quantity, entry, risk, reward, ratio: risk && reward ? reward / risk : null, notional };
}
