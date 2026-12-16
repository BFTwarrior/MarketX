"use client";

import { atom } from "jotai";
import { buildOrderPrefillFromPositionDrawing } from "@/components/chart/drawing/tools/positionTradePrefill";
import { candlesAtom, drawingsAtom, selectedDrawingIdAtom, selectedDrawingIdsAtom, symbolAtom } from "./chartAtoms";
import type { AtomGet, AtomSet } from "./chartKernel";
import { isPositionDrawing, latestMarketPrice, positionLotSymbolInfo } from "./drawingPersistence";
import { mt5SymbolInfoAtom } from "@/store/mt5Store";
import { setOrderPrefillAtom } from "@/store/tradeStore";

function syncSelectedPositionPrefill(
  get: AtomGet,
  set: AtomSet,
  selectedId: string | null,
): void {
  const drawing = selectedId
    ? get(drawingsAtom).find((item) => item.id === selectedId)
    : null;
  if (!isPositionDrawing(drawing)) return;

  const symbol = get(symbolAtom);
  const prefill = buildOrderPrefillFromPositionDrawing(
    drawing,
    latestMarketPrice(get(candlesAtom)),
    {
      symbolInfo: positionLotSymbolInfo(
        symbol,
        get(mt5SymbolInfoAtom)[symbol],
      ),
    },
  );
  if (prefill) set(setOrderPrefillAtom, prefill);
}

export const selectDrawingAtom = atom(
  null,
  (_get, set, selectedDrawingId: string | null) => {
    set(selectedDrawingIdAtom, selectedDrawingId);
    set(
      selectedDrawingIdsAtom,
      selectedDrawingId ? new Set([selectedDrawingId]) : new Set(),
    );
    syncSelectedPositionPrefill(_get, set, selectedDrawingId);
  },
);

export const toggleSelectDrawingAtom = atom(null, (_get, set, id: string) => {
  const prev = _get(selectedDrawingIdsAtom);
  const next = new Set(prev);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  set(selectedDrawingIdsAtom, next);
  const onlySelectedId = next.size === 1 ? [...next][0] : null;
  set(selectedDrawingIdAtom, onlySelectedId);
  syncSelectedPositionPrefill(_get, set, onlySelectedId);
});

export const setSelectedDrawingIdsAtom = atom(
  null,
  (_get, set, ids: Iterable<string>) => {
    const selected = new Set(ids);
    set(selectedDrawingIdsAtom, selected);
    set(selectedDrawingIdAtom, selected.size === 1 ? [...selected][0] : null);
  },
);

export const selectAllAtom = atom(null, (_get, set) => {
  const ids = new Set(
    _get(drawingsAtom)
      .filter((d) => d.visible !== false)
      .map((d) => d.id),
  );
  set(selectedDrawingIdsAtom, ids);
  set(selectedDrawingIdAtom, null);
});

export const editingDrawingIdAtom = atom<string | null>(null);

export const setEditingDrawingAtom = atom(
  null,
  (_get, set, id: string | null) => {
    set(editingDrawingIdAtom, id);
  },
);
