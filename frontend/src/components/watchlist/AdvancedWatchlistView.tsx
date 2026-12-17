"use client";

import { useEffect, useMemo, useState } from "react";
import { useAtomValue } from "jotai";
import { appLanguageAtom } from "@/store/localeStore";
import { useMarketSymbols } from "@/store/marketSymbolStore";
import { activeWatchlistAtom } from "@/store/watchlistStore";
import { WATCHLIST_COPY } from "./watchlistDetailsCopy";
import type { GroupTab } from "./advancedWatchlistModel";
import { AdvancedWatchlistShell } from "./AdvancedWatchlistShell";

export interface AdvancedWatchlistViewProps {
  open: boolean;
  onClose: () => void;
  onSelectSymbol?: (ticker: string) => void;
}

export function AdvancedWatchlistView({
  open,
  onClose,
  onSelectSymbol,
}: AdvancedWatchlistViewProps) {
  const language = useAtomValue(appLanguageAtom);
  const copy = WATCHLIST_COPY[language];
  const activeList = useAtomValue(activeWatchlistAtom);
  const catalog = useMarketSymbols();
  const [query, setQuery] = useState("");
  const [groupTab, setGroupTab] = useState<GroupTab>("price");

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const metaById = useMemo(
    () => new Map(catalog.map((symbol) => [symbol.id, symbol])),
    [catalog],
  );
  const rows = useMemo(
    () => filterWatchlistRows(activeList.symbols, metaById, query),
    [activeList.symbols, metaById, query],
  );
  const groups = useMemo(
    () => groupWatchlistRows(rows, metaById, copy.unknown),
    [copy.unknown, metaById, rows],
  );

  if (!open) return null;
  return (
    <AdvancedWatchlistShell
      copy={copy}
      listName={activeList.name}
      groupTab={groupTab}
      query={query}
      groups={groups}
      rowCount={rows.length}
      onGroupTabChange={setGroupTab}
      onQueryChange={setQuery}
      onSelectSymbol={onSelectSymbol}
      onClose={onClose}
    />
  );
}

function filterWatchlistRows(
  symbols: readonly string[],
  metaById: ReadonlyMap<string, { name: string }>,
  query: string,
) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return symbols;
  return symbols.filter((ticker) => {
    const name = metaById.get(ticker)?.name ?? "";
    return (
      ticker.toLowerCase().includes(normalized) ||
      name.toLowerCase().includes(normalized)
    );
  });
}

function groupWatchlistRows(
  rows: readonly string[],
  metaById: ReadonlyMap<string, { exchange: string }>,
  unknownLabel: string,
) {
  const byExchange = new Map<string, string[]>();
  for (const ticker of rows) {
    const exchange = metaById.get(ticker)?.exchange ?? unknownLabel;
    const bucket = byExchange.get(exchange) ?? [];
    bucket.push(ticker);
    byExchange.set(exchange, bucket);
  }
  return [...byExchange];
}
