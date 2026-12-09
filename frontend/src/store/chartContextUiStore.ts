import { atom } from "jotai";

export const indicatorBrowserOpenAtom = atom(false);
export const chartAlertTargetAtom = atom<{ symbol: string; price: number } | null>(null);
