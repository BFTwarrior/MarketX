"use client";

import { useI18n } from "@/hooks/useI18n";
import { getTradeWorkspaceCopy, tradeWorkspaceValue } from "@/i18n/tradeWorkspaceCopy";
import {
  positionsAtom, closePositionAtom, cancelPendingAtom, tradeSymbolAtom, timeAtom, priceAtom,
} from "@/store/tradeStore";
import { executionModeAtom } from "@/store/mt5Store";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { fmtMoney, fmtPrice } from "@/utils/format";
import { fmtDateTime } from "@/utils/time";
import { useAtomValue, useSetAtom } from "jotai";
import { cn } from "@/utils/cn";
import { Ban, Pencil, X } from "lucide-react";
import { useReplayTrading } from "@/store/replayTradingClientStore";
import { usePlatformDialog } from "@/components/ui/PlatformDialog";
import { BrokerPositions } from "./BrokerPositions";
import type { Position } from "@/types";

/** Open & pending positions with mark-to-market P/L and close controls. */
export function PositionsTable() {
  const executionMode = useAtomValue(executionModeAtom);
  const replayTrading = useReplayTrading();
  if (executionMode === "mt5") return <BrokerPositions />;
  if (replayTrading.active) return <ReplayPositions replayTrading={replayTrading} />;
  return <SimulatedPositions />;
}

function ReplayPositions({ replayTrading }: { replayTrading: ReturnType<typeof useReplayTrading> }) {
  const { language } = useI18n();
  const copy = getTradeWorkspaceCopy(language);
  const { requestPrompt, dialog } = usePlatformDialog();
  const replayPositions = replayTrading.positions.filter(
    (position) => Math.abs(position.netQuantity) > 1e-12,
  );
  const pending = replayTrading.orders.filter(
    (order) => order.status === "pending" || order.status === "partially_filled",
  );
  return (
    <>
    <div className="min-w-0 flex-1 overflow-auto bg-terminal-panel">
      <table className="w-full border-collapse text-2xs">
        <thead className="sticky top-0 bg-terminal-panel-2 text-ink-faint">
          <tr className="border-b border-terminal-border [&>th]:h-7 [&>th]:px-2 [&>th]:text-left [&>th]:font-medium">
            <th>Symbol</th><th>Side</th><th>Type</th><th>Qty</th><th>Entry</th>
            <th>{copy.stopLoss}</th><th>{copy.takeProfit}</th><th className="text-right">P/L</th><th>Status</th><th></th>
          </tr>
        </thead>
        <tbody>
          {replayPositions.length === 0 && pending.length === 0 && (
            <tr><td colSpan={10} className="px-3 py-8 text-center text-ink-faint">
              No replay positions. Orders and fills are isolated to this replay session.
            </td></tr>
          )}
          {replayPositions.map((position) => {
            const side = position.netQuantity > 0 ? "long" : "short";
            const prec = getMarketSymbol(position.symbol)?.pricePrecision ?? 2;
            const entryOrder = [...replayTrading.orders].reverse().find(
              (order) => order.trackId === position.trackId && order.status === "filled" &&
                ((position.netQuantity > 0 && order.side === "buy") ||
                  (position.netQuantity < 0 && order.side === "sell")),
            );
            const editBracket = () => {
              if (!entryOrder) return;
              void requestPrompt({
                title: "Replay stop loss",
                description: "Leave blank to remove the stop loss.",
                label: "Stop loss",
                defaultValue: position.stopLoss?.toString() ?? "",
                placeholder: "Optional price",
                confirmLabel: "Next",
              }).then((stopText) => {
                if (stopText == null) return;
                void requestPrompt({
                  title: "Replay take profit",
                  description: "Leave blank to remove the take profit.",
                  label: "Take profit",
                  defaultValue: position.takeProfit?.toString() ?? "",
                  placeholder: "Optional price",
                  confirmLabel: "Save bracket",
                }).then((targetText) => {
                  if (targetText == null) return;
                  const stopLoss = stopText.trim() ? Number(stopText) : undefined;
                  const takeProfit = targetText.trim() ? Number(targetText) : undefined;
                  if ((stopLoss != null && (!Number.isFinite(stopLoss) || stopLoss <= 0)) ||
                    (takeProfit != null && (!Number.isFinite(takeProfit) || takeProfit <= 0))) return;
                  void replayTrading.updateBracket(entryOrder.id, stopLoss, takeProfit);
                });
              });
            };
            return (
              <tr key={position.id} className="border-b border-terminal-border hover:bg-terminal-hover [&>td]:h-8 [&>td]:px-2">
                <td className="font-semibold text-ink">{position.symbol}</td>
                <td className={side === "long" ? "text-bull" : "text-bear"}>{tradeWorkspaceValue(language, side.toUpperCase())}</td>
                <td className="text-ink-muted">{tradeWorkspaceValue(language, "market")}</td>
                <td className="tabular">{Math.abs(position.netQuantity).toFixed(4)}</td>
                <td className="tabular">{fmtPrice(position.averagePrice, prec)}</td>
                <td className="tabular text-ink-muted">{position.stopLoss ? fmtPrice(position.stopLoss, prec) : "-"}</td>
                <td className="tabular text-ink-muted">{position.takeProfit ? fmtPrice(position.takeProfit, prec) : "-"}</td>
                <td className="tabular text-right" style={{ color: position.unrealizedPnl >= 0 ? "var(--bull)" : "var(--bear)" }}>{fmtMoney(position.unrealizedPnl)}</td>
                <td><span className="rounded-xs bg-bull/15 px-1.5 py-0.5 text-xs uppercase text-bull">{tradeWorkspaceValue(language, "open")}</span></td>
                <td className="text-right"><div className="flex items-center justify-end gap-1">
                  <button disabled={!entryOrder} onClick={editBracket} title="Edit replay bracket" className="inline-flex h-5 w-5 items-center justify-center rounded-xs bg-terminal-hover text-ink hover:bg-brand hover:text-white disabled:opacity-40"><Pencil size={11} /></button>
                  <button onClick={() => void replayTrading.close(position.id, 0.5)} className="inline-flex h-5 min-w-5 items-center justify-center rounded-xs bg-terminal-hover px-1 text-xs text-ink hover:bg-brand hover:text-white">1/2</button>
                  <button onClick={() => void replayTrading.close(position.id)} className="inline-flex h-5 w-5 items-center justify-center rounded-xs bg-terminal-hover text-ink hover:bg-bear hover:text-white"><X size={12} /></button>
                </div></td>
              </tr>
            );
          })}
          {pending.map((order) => {
            const symbol = replayTrading.symbol ?? "Replay";
            const price = order.limitPrice ?? order.stopPrice ?? 0;
            const prec = getMarketSymbol(symbol)?.pricePrecision ?? 5;
            return (
              <tr key={order.id} className="border-b border-terminal-border hover:bg-terminal-hover [&>td]:h-8 [&>td]:px-2">
                <td className="font-semibold text-ink">{symbol}</td>
                <td className={order.side === "buy" ? "text-bull" : "text-bear"}>{tradeWorkspaceValue(language, order.side.toUpperCase())}</td>
                <td className="capitalize text-ink-muted">{tradeWorkspaceValue(language, order.orderType)}</td>
                <td className="tabular">{(order.quantity - order.filledQuantity).toFixed(4)}</td>
                <td className="tabular">{fmtPrice(price, prec)}</td>
                <td className="tabular text-ink-muted">{order.stopLoss ? fmtPrice(order.stopLoss, prec) : "-"}</td>
                <td className="tabular text-ink-muted">{order.takeProfit ? fmtPrice(order.takeProfit, prec) : "-"}</td>
                <td className="text-right text-ink-faint">-</td>
                <td><span className="rounded-xs bg-choch/15 px-1.5 py-0.5 text-xs uppercase text-choch">{tradeWorkspaceValue(language, "pending")}</span></td>
                <td className="text-right"><button onClick={() => void replayTrading.cancel(order.id)} className="inline-flex h-5 w-5 items-center justify-center rounded-xs bg-terminal-hover text-ink-faint hover:text-bear"><Ban size={12} /></button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    {dialog}
    </>
  );
}

function SimulatedPositions() {
  const { language } = useI18n();
  const copy = getTradeWorkspaceCopy(language);
  const positions = useAtomValue(positionsAtom);
  const closePosition = useSetAtom(closePositionAtom);
  const cancelPending = useSetAtom(cancelPendingAtom);
  const symbol = useAtomValue(tradeSymbolAtom);
  const time = useAtomValue(timeAtom);
  const price = useAtomValue(priceAtom);
  const live = positions.filter(
    (p) => p.status === "open" || p.status === "pending",
  );
  return (
    <div className="min-w-0 flex-1 overflow-auto bg-terminal-panel">
      <table className="w-full border-collapse text-2xs">
        <thead className="sticky top-0 bg-terminal-panel-2 text-ink-faint">
          <tr className="border-b border-terminal-border [&>th]:h-7 [&>th]:px-2 [&>th]:text-left [&>th]:font-medium">
            <th>Symbol</th>
            <th>Side</th>
            <th>Type</th>
            <th>Qty</th>
            <th>Entry</th>
            <th>{copy.stopLoss}</th>
            <th>{copy.takeProfit}</th>
            <th className="text-right">P/L</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {live.length === 0 && (
            <tr>
              <td colSpan={10} className="px-3 py-8 text-center text-ink-faint">
                No open positions. Place an order or press B / S.
              </td>
            </tr>
          )}
          {live.map(p => (
            <SimulationRow
              key={p.id}
              p={p}
              canClose={symbol === p.symbol && price > 0 && time >= p.openTime}
              closePosition={closePosition}
              cancelPending={cancelPending}
            />
          ))}
        </tbody>
      </table>
      {live.some((p) => p.status === "pending") && (
        <div className="px-2 py-1 text-xs text-ink-faint">
          Pending orders follow matching market prices -{" "}
          {fmtDateTime(time)}
        </div>
      )}
    </div>
  );
}

function SimulationRow({ p, canClose, closePosition, cancelPending }: {
  p: Position;
  canClose: boolean;
  closePosition: (request: { id: string; fraction: number }) => void;
  cancelPending: (id: string) => void;
}) {
  const { language } = useI18n();
  const prec = getMarketSymbol(p.symbol)?.pricePrecision ?? 2;
  const pnl = p.status === "open" ? p.unrealizedPnl : 0;
  return (
    <tr

      className="border-b border-terminal-border hover:bg-terminal-hover [&>td]:h-8 [&>td]:px-2"
    >
      <td className="font-semibold text-ink">{p.symbol}</td>
      <td>
        <span
          style={{
            color: p.side === "long" ? "var(--bull)" : "var(--bear)",
          }}
        >
          {tradeWorkspaceValue(language, p.side.toUpperCase())}
        </span>
      </td>
      <td className="capitalize text-ink-muted">{tradeWorkspaceValue(language, p.type)}</td>
      <td className="tabular">{p.remaining.toFixed(4)}</td>
      <td className="tabular">{fmtPrice(p.entry, prec)}</td>
      <td className="tabular text-ink-muted">
        {p.stopLoss ? fmtPrice(p.stopLoss, prec) : "-"}
      </td>
      <td className="tabular text-ink-muted">
        {p.takeProfit ? fmtPrice(p.takeProfit, prec) : "-"}
      </td>
      <td
        className="tabular text-right"
        style={{ color: pnl >= 0 ? "var(--bull)" : "var(--bear)" }}
      >
        {p.status === "open" ? fmtMoney(pnl) : "-"}
      </td>
      <td>
        <span
          className={cn(
            "rounded-xs px-1.5 py-0.5 text-xs uppercase",
            p.status === "open"
              ? "bg-bull/15 text-bull"
              : "bg-choch/15 text-choch",
          )}
        >
          {tradeWorkspaceValue(language, p.status)}
        </span>
      </td>
      <td className="text-right">
        <div className="flex items-center justify-end gap-1">
          {p.status === "open" && (
            <>
              <button
                disabled={!canClose}
                onClick={() =>
                  closePosition({ id: p.id, fraction: 0.5 })
                }
                className="inline-flex h-5 min-w-5 items-center justify-center rounded-xs bg-terminal-hover px-1 text-xs text-ink hover:bg-brand hover:text-white disabled:pointer-events-none disabled:text-ink-faint"
                aria-label="Close 50%"
              >
                1/2
              </button>
              <button
                disabled={!canClose}
                onClick={() =>
                  closePosition({ id: p.id, fraction: 1 })
                }
                className="inline-flex h-5 w-5 items-center justify-center rounded-xs bg-terminal-hover text-ink hover:bg-bear hover:text-white disabled:pointer-events-none disabled:text-ink-faint"
                aria-label="Close 100%"
              >
                <X size={12} />
              </button>
            </>
          )}
          {p.status === "pending" && (
            <button
              onClick={() => cancelPending(p.id)}
              title="Cancel"
              className="inline-flex h-5 w-5 items-center justify-center rounded-xs bg-terminal-hover text-ink-faint hover:text-bear"
            >
              <Ban size={12} />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}
