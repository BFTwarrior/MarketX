import { atom } from "jotai";

/** Controls the long-press OHLC tooltip independently from drawing preferences. */
export const chartValueTooltipEnabledAtom = atom(true);
