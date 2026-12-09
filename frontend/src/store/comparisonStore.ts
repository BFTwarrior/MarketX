"use client";

import { atom, useAtomValue, useSetAtom } from "jotai";

export type ComparisonSymbol = {
  symbol: string;
  color: string;
};

export const comparisonSymbolsAtom = atom<ComparisonSymbol[]>([]);

export const addComparisonSymbolAtom = atom(
  null,
  (get, set, symbol: string) => {
    const normalized = symbol.trim().toUpperCase();
    if (!normalized) return;
    const current = get(comparisonSymbolsAtom);
    if (current.some((entry) => entry.symbol === normalized)) return;
    const palette = ["#2962ff", "#ff9800", "#7b1fa2", "#089981", "#f23645"];
    const color = palette[current.length % palette.length];
    set(comparisonSymbolsAtom, [
      ...current,
      { symbol: normalized, color },
    ]);
  },
);

export const removeComparisonSymbolAtom = atom(
  null,
  (get, set, symbol: string) => {
    set(
      comparisonSymbolsAtom,
      get(comparisonSymbolsAtom).filter((entry) => entry.symbol !== symbol),
    );
  },
);

export function useComparisonSymbols(): ComparisonSymbol[] {
  return useAtomValue(comparisonSymbolsAtom);
}

export function useAddComparisonSymbol() {
  return useSetAtom(addComparisonSymbolAtom);
}

export function useRemoveComparisonSymbol() {
  return useSetAtom(removeComparisonSymbolAtom);
}
