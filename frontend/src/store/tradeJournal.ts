import { getDefaultStore } from "jotai";
import type { Position } from "@/types";
import { uid } from "@/utils/id";
import { rMultiple } from "@/services/tradeEngine";
import { addJournalEntryAtom } from "./journalStore";

/** Persist a closed position as a journal entry. */
export function journalize(p: Position) {
  if (p.status !== "closed") return;
  const closeFills = p.fills.filter((f) => f.kind !== "open");
  const exitQty =
    closeFills.reduce((s, f) => s + Math.abs(f.quantity), 0) || p.quantity;
  const exitPrice =
    closeFills.reduce((s, f) => s + f.price * Math.abs(f.quantity), 0) /
    (exitQty || 1);

  getDefaultStore().set(addJournalEntryAtom, {
    id: uid("jrn"),
    symbol: p.symbol,
    side: p.side,
    entryTime: p.openTime,
    exitTime: p.closeTime ?? p.openTime,
    entryPrice: p.entry,
    exitPrice,
    quantity: p.quantity,
    pnl: p.realizedPnl,
    rr: rMultiple(p.realizedPnl, p.riskAmount),
    riskAmount: p.riskAmount,
    notes: p.notes,
  });
}
