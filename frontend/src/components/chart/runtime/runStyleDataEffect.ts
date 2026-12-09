import type { MutableRefObject } from "react";

import type { Candle } from "@/types";
import { chartStyleDataSignature } from "./chartStyleDataSignature";

/**
 * Keeps the hook's per-effect baseline refresh outside the data-write gate.
 * The callback receives the ref itself because style writers replace its map.
 */
export function runStyleDataEffect(args: {
  candles: Candle[];
  candlesForBaseRef: MutableRefObject<Candle[]>;
  baselineApply: (() => void) | null;
  dataSigRef: MutableRefObject<string | null>;
  sourceTimeRef: MutableRefObject<Map<number, number>>;
  write: (sourceTimeRef: MutableRefObject<Map<number, number>>) => void;
}): void {
  args.candlesForBaseRef.current = args.candles;
  args.baselineApply?.();

  const dataSig = chartStyleDataSignature(args.candles);
  if (args.dataSigRef.current === dataSig) return;
  args.dataSigRef.current = dataSig;
  args.write(args.sourceTimeRef);
}
