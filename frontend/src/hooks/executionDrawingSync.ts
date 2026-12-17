import { getDefaultStore } from "jotai";
import { getExecutionAccountState } from "@/services/api/resources/executionApi";
import { reconcilePositionDrawingExecution } from "@/services/execution/positionDrawingLink";
import { drawingsAtom, updateDrawingAtom } from "@/store/chartStore";
import { projectExecutionAccountState } from "@/hooks/executionAccountProjection";

type ExecutionAccountState = Awaited<ReturnType<typeof getExecutionAccountState>>;
type ExecutionOutcome = NonNullable<ExecutionAccountState["commandOutcomes"]>[number];
type ExecutionStore = ReturnType<typeof getDefaultStore>;
type ProjectedState = ReturnType<typeof projectExecutionAccountState>;

export function syncPositionDrawingExecutions(
  store: ExecutionStore,
  accountId: string,
  outcomes: ExecutionOutcome[],
  positions: ProjectedState["positions"],
  pendingOrders: ProjectedState["pendingOrders"],
) {
  for (const drawing of store.get(drawingsAtom)) {
    if (!drawing.execution) continue;
    const reconciled = reconcilePositionDrawingExecution({
      execution: drawing.execution,
      accountId,
      outcomes,
      positions,
      pendingOrders,
    });
    if (!reconciled) continue;
    const brokerTrade = reconciled.position ?? reconciled.pendingOrder;
    const entry = reconciled.position?.openPrice ?? reconciled.pendingOrder?.price;
    const stop = reconciled.position?.sl ?? reconciled.pendingOrder?.sl;
    const target = reconciled.position?.tp ?? reconciled.pendingOrder?.tp;
    const points =
      brokerTrade && entry != null
        ? drawing.points.map((point, index) => ({
            ...point,
            price:
              index === 0
                ? entry
                : index === 1 && target != null
                  ? target
                  : index === 2 && stop != null
                    ? stop
                    : point.price,
          }))
        : drawing.points;
    store.set(updateDrawingAtom, {
      id: drawing.id,
      patch: {
        execution: reconciled.execution,
        tradeStatus: reconciled.tradeStatus,
        ...(points !== drawing.points ? { points } : {}),
        ...(stop != null ? { stop } : {}),
        ...(target != null ? { target } : {}),
      },
    });
  }
}
