"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import { getTradeWorkspaceCopy, tradeWorkspaceValue } from "@/i18n/tradeWorkspaceCopy";
import { selectedExecutionAccountAtom } from "@/store/executionRegistryStore";
import {
  mt5AccountAtom,
  closeMt5PositionAtom,
  cancelMt5OrderAtom,
  mt5PendingOrdersAtom,
  mt5PositionsAtom,
} from "@/store/mt5Store";
import { getMarketSymbol } from "@/services/market-data/symbols";
import { makeClientCommandId } from "@/services/execution/identifiers";
import { fmtMoney, fmtPrice } from "@/utils/format";
import { atom, useAtomValue, useSetAtom, useStore } from "jotai";
import { Ban, Copy, Pencil, X } from "lucide-react";
import { usePlatformDialog } from "@/components/ui/PlatformDialog";
import { CopyTradeDialog, type CopyableMt5Trade } from "./CopyTradeDialog";
import { Mt5OrderEditorDialog, type EditableMt5Trade } from "./Mt5OrderEditorDialog";

const brokerScopeAtom = atom((get) => {
  const active = get(selectedExecutionAccountAtom);
  const account = get(mt5AccountAtom);
  return JSON.stringify([active?.id, account?.broker, account?.server, account?.accountId]);
});

const brokerRowsAtom = atom((get): EditableMt5Trade[] => [
  ...get(mt5PositionsAtom).map((position) => ({ kind: "position" as const, position })),
  ...get(mt5PendingOrdersAtom).map((order) => ({ kind: "pendingOrder" as const, order })),
]);

// Price and P/L updates should reach a dialog without changing its identity.
// A different ticket incarnation, order size or protection invalidates its draft.
function tradeIdentity(trade: EditableMt5Trade) {
  const row = trade.kind === "position" ? trade.position : trade.order;
  const opening =
    trade.kind === "position"
      ? [trade.position.openedAt, trade.position.openPrice]
      : [trade.order.createdAt, trade.order.type, trade.order.price];
  return JSON.stringify([
    trade.kind,
    row.ticket,
    row.symbol,
    row.brokerSymbol,
    row.side,
    row.volume,
    row.sl,
    row.tp,
    ...opening,
  ]);
}

function useSelectedTrade(rows: EditableMt5Trade[]) {
  const [identity, setIdentity] = useState<string | null>(null);
  const current =
    identity === null ? null : (rows.find((item) => tradeIdentity(item) === identity) ?? null);
  useEffect(() => {
    if (identity !== null && !current) setIdentity(null);
  }, [identity, current]);
  function select(trade: EditableMt5Trade | null) {
    setIdentity(trade ? tradeIdentity(trade) : null);
  }
  return [current, select] as const;
}

function useBrokerControls(rows: EditableMt5Trade[]) {
  const store = useStore();
  const scope = useAtomValue(brokerScopeAtom);
  const { language } = useI18n();
  const closeMt5Position = useSetAtom(closeMt5PositionAtom);
  const cancelMt5Order = useSetAtom(cancelMt5OrderAtom);
  const { requestConfirm, dialog } = usePlatformDialog();
  const [copyTrade, setCopyTrade] = useSelectedTrade(rows);
  const [editingTrade, setEditingTrade] = useSelectedTrade(rows);
  function isCurrent(trade: EditableMt5Trade) {
    return (
      scope === store.get(brokerScopeAtom) &&
      store.get(brokerRowsAtom).some((row) => tradeIdentity(row) === tradeIdentity(trade))
    );
  }
  return {
    isCurrent,
    language,
    closeMt5Position,
    cancelMt5Order,
    requestConfirm,
    dialog,
    copyTrade,
    setCopyTrade,
    editingTrade,
    setEditingTrade,
  };
}

type Controls = ReturnType<typeof useBrokerControls>;

async function confirmExit(trade: CopyableMt5Trade, controls: Controls) {
  const pending = trade.kind === "pendingOrder";
  const ticket = pending ? trade.order.ticket : trade.position.ticket;
  const accepted = await controls.requestConfirm({
    title: pending ? `Cancel pending order ${ticket}?` : `Close MT5 ticket ${ticket}?`,
    description: pending
      ? "The cancellation will be sent to the broker account."
      : "The live position will be closed at the broker.",
    confirmLabel: pending ? "Cancel order" : "Close position",
    tone: "danger",
  });
  if (!accepted || !controls.isCurrent(trade)) return;
  if (pending) {
    controls.cancelMt5Order({ clientOrderId: makeClientCommandId("exec_cancel"), ticket });
  } else {
    controls.closeMt5Position({ clientOrderId: makeClientCommandId("exec_close"), ticket });
  }
}

type RowProps = { trade: CopyableMt5Trade; controls: Controls };

function BrokerActions({ trade, controls }: RowProps) {
  const pending = trade.kind === "pendingOrder";
  const name = pending ? "pending order" : "position";
  const ticket = pending ? trade.order.ticket : trade.position.ticket;
  const exit = pending ? "Cancel pending order" : "Close position";
  const buttonStyle =
    "inline-flex h-5 w-5 items-center justify-center rounded-xs bg-terminal-hover text-ink hover:text-white";
  return (
    <div className="flex items-center justify-end gap-1">
      <button
        type="button"
        onClick={() => controls.setEditingTrade(trade)}
        className={buttonStyle + " hover:bg-brand focus-ring"}
        title={
          pending ? "Edit pending entry, stop loss, and take profit" : "Edit stop loss and take profit"
        }
        aria-label={`Edit ${name} ${ticket}`}
      >
        <Pencil size={11} />
      </button>
      <button
        type="button"
        onClick={() => controls.setCopyTrade(trade)}
        className={buttonStyle + " hover:bg-brand focus-ring"}
        title={`Copy ${name}`}
        aria-label={`Copy ${name} ${ticket}`}
      >
        <Copy size={11} />
      </button>
      <button
        type="button"
        onClick={() => void confirmExit(trade, controls)}
        className={buttonStyle + " hover:bg-bear"}
        title={exit}
        aria-label={`${exit} ${ticket}`}
      >
        {pending ? <Ban size={12} /> : <X size={12} />}
      </button>
    </div>
  );
}

function BrokerRow({ trade, controls }: RowProps) {
  const { language } = controls;
  const pending = trade.kind === "pendingOrder";
  const item = pending ? trade.order : trade.position;
  const precision = getMarketSymbol(item.symbol)?.pricePrecision ?? 2;
  const entry = pending ? trade.order.price : trade.position.openPrice;
  const positive = pending ? trade.order.side === "buy" : trade.position.side === "long";
  return (
    <tr className="border-b border-terminal-border hover:bg-terminal-hover [&>td]:h-8 [&>td]:px-2">
      <td className="font-semibold text-ink">{item.symbol}</td>
      <td className={positive ? "text-bull" : "text-bear"}>
        {tradeWorkspaceValue(language, item.side.toUpperCase())}
      </td>
      <td className={pending ? "capitalize text-ink-muted" : "text-ink-muted"}>
        {tradeWorkspaceValue(language, pending ? trade.order.type : "market")}
      </td>
      <td className="tabular">{item.volume.toFixed(4)}</td>
      <td className="tabular">{fmtPrice(entry, precision)}</td>
      {pending ? (
        <td className="text-ink-faint">{tradeWorkspaceValue(language, "pending")}</td>
      ) : (
        <td className="tabular">{fmtPrice(trade.position.currentPrice, precision)}</td>
      )}
      <td className="tabular text-ink-muted">{item.sl ? fmtPrice(item.sl, precision) : "-"}</td>
      <td className="tabular text-ink-muted">{item.tp ? fmtPrice(item.tp, precision) : "-"}</td>
      {pending ? (
        <td className="text-right text-ink-faint">-</td>
      ) : (
        <td
          className="tabular text-right"
          style={{ color: trade.position.profit >= 0 ? "var(--bull)" : "var(--bear)" }}
        >
          {fmtMoney(trade.position.profit)}
        </td>
      )}
      <td className="text-right">
        <BrokerActions trade={trade} controls={controls} />
      </td>
    </tr>
  );
}

export function BrokerPositions() {
  const scope = useAtomValue(brokerScopeAtom);
  return <BrokerPositionTable key={scope} />;
}

function BrokerPositionTable() {
  const rows = useAtomValue(brokerRowsAtom);
  const controls = useBrokerControls(rows);
  const { language, dialog, copyTrade, setCopyTrade, editingTrade, setEditingTrade } = controls;
  const copy = getTradeWorkspaceCopy(language);
  return (
    <>
      <div className="min-w-0 flex-1 overflow-auto bg-terminal-panel">
        <table className="w-full border-collapse text-2xs">
          <thead className="sticky top-0 bg-terminal-panel-2 text-ink-faint">
            <tr className="border-b border-terminal-border [&>th]:h-7 [&>th]:px-2 [&>th]:text-left [&>th]:font-medium">
              <th>Symbol</th>
              <th>Side</th>
              <th>Type</th>
              <th>Volume</th>
              <th>Entry</th>
              <th>Current</th>
              <th>{copy.stopLoss}</th>
              <th>{copy.takeProfit}</th>
              <th className="text-right">P/L</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={10} className="px-3 py-8 text-center text-ink-faint">
                  No broker positions. Connect the EA and send a live order from the ticket.
                </td>
              </tr>
            )}
            {rows.map((trade) => (
              <BrokerRow
                key={
                  trade.kind === "position" ? `pos-${trade.position.ticket}` : `order-${trade.order.ticket}`
                }
                trade={trade}
                controls={controls}
              />
            ))}
          </tbody>
        </table>
      </div>
      {dialog}
      {copyTrade && <CopyTradeDialog trade={copyTrade} onClose={() => setCopyTrade(null)} />}
      {editingTrade && <Mt5OrderEditorDialog trade={editingTrade} onClose={() => setEditingTrade(null)} />}
    </>
  );
}
