import type { RefObject } from "react";

import type { CreationSession } from "./CreationSession";
import type { Machine } from "./machine";

/**
 * Releases an in-flight creation session when the drawing layer goes away.
 *
 * A `DrawingLayer` can unmount while its chart instance survives - an inactive
 * pane keeps its `PriceChart`. If a creation session was still open at that
 * moment, the chart's `"drawing-imperative"` pan and zoom lock would stay held,
 * so a surviving pane could no longer be panned or zoomed. Releasing it here is
 * the only place that does it.
 *
 * Reading the machine at teardown time is deliberate. `patchMachine` and
 * `reset` replace the machine object wholesale instead of mutating it, so a
 * value captured when the effect was installed would always be the initial
 * `Idle` machine and the guard below could never fire. Hoisting the read into
 * this module also keeps the `react-hooks/exhaustive-deps` ref-in-cleanup
 * warning from firing on a read that is intentional.
 */
export function finishCreationOnTeardown(
  machineRef: RefObject<Machine>,
  creationSessionRef: RefObject<CreationSession | null>,
  reset: () => void,
): void {
  if (machineRef.current.state !== "Drawing") return;

  creationSessionRef.current?.cancel();
  reset();
}
