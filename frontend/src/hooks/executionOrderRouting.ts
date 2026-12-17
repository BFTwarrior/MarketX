import {
  routeExecutionOrder,
  type ExecutionTargetSubmission,
} from "@/services/api/resources/executionApi";
import { buildExecutionOrderRequest } from "@/services/execution/orderRouting";
import { userFacingErrorMessage } from "@/services/feedback/errorReporter";
import {
  executionAccountsAtom,
  copyTargetsAtom,
} from "@/store/executionRegistryStore";
import { addMt5LogAtom, mt5PendingCommandsAtom } from "@/store/mt5Store";
import { pushToastAtom } from "@/store/toastStore";
import { drawingsAtom, updateDrawingAtom } from "@/store/chartStore";
import { getDefaultStore } from "jotai";
import type { ExecutionAccountSummary } from "@/types/execution";
import type { Mt5OrderRequest } from "@/types/mt5";

type ExecutionStore = ReturnType<typeof getDefaultStore>;
type SelectedExecutionAccount = ExecutionAccountSummary;
type ExecutionOrderResponse = Awaited<ReturnType<typeof routeExecutionOrder>>;
type RouteTarget = ExecutionOrderResponse["targets"][number];
type QueuedTarget = Extract<RouteTarget, { status: "queued" }>;
type WaitingTarget = Extract<RouteTarget, { status: "waiting" }>;
type RejectedTarget = Extract<
  ExecutionTargetSubmission,
  { status: "rejected" | "unavailable" }
>;
type RouteOutcomeGroups = {
  queued: QueuedTarget[];
  waiting: WaitingTarget[];
  propRiskCapped: QueuedTarget[];
  rejected: RejectedTarget[];
  accepted: number;
};

export function sendOrder(
  order: Mt5OrderRequest,
  selectedAccount: SelectedExecutionAccount,
  store: ExecutionStore,
): string | null {
  let request: ReturnType<typeof buildExecutionOrderRequest>;
  try {
    request = buildExecutionOrderRequest({
      order,
      selected: selectedAccount,
      copyTargets: store.get(copyTargetsAtom),
      accounts: store.get(executionAccountsAtom),
    });
  } catch {
    return null;
  }
  markDrawingPending(store, order, selectedAccount.id);
  void routeExecutionOrder(request)
    .then((response) =>
      handleOrderRouteResponse(response, order, selectedAccount, store),
    )
    .catch((error: unknown) => handleOrderRouteFailure(error, order, store));
  return order.clientOrderId;
}

function markDrawingPending(
  store: ExecutionStore,
  order: Mt5OrderRequest,
  accountId: string,
) {
  if (!order.drawingId) return;
  const drawing = store
    .get(drawingsAtom)
    .find((candidate) => candidate.id === order.drawingId);
  if (!drawing || (drawing.tool !== "long" && drawing.tool !== "short")) return;
  store.set(updateDrawingAtom, {
    id: drawing.id,
    patch: {
      tradeStatus: "pending",
      execution: {
        accountId,
        clientCommandId: order.clientOrderId,
        status: "submitting",
        updatedAt: Date.now(),
      },
    },
  });
}

function handleOrderRouteResponse(
  response: ExecutionOrderResponse,
  order: Mt5OrderRequest,
  selectedAccount: SelectedExecutionAccount,
  store: ExecutionStore,
) {
  const outcomes = groupRouteOutcomes(response);
  const selectedAccepted = [...outcomes.queued, ...outcomes.waiting].some(
    (target) => target.accountId === selectedAccount.id,
  );
  updateDrawingRouteStatus(store, order, selectedAccepted);
  const accounts = store.get(executionAccountsAtom);
  const accountName = (accountId: string) =>
    accounts.find((account) => account.id === accountId)?.label ?? accountId;
  store.set(mt5PendingCommandsAtom, (commands) =>
    commands.map((command) =>
      command.id === order.clientOrderId
        ? { ...command, status: outcomes.accepted > 0 ? "acked" : "rejected" }
        : command,
    ),
  );
  store.set(addMt5LogAtom, {
    level: outcomes.rejected.length > 0 ? "warn" : "info",
    direction: "gateway",
    type: "order.route",
    message: `${outcomes.queued.length} queued, ${outcomes.waiting.length} waiting, ${outcomes.rejected.length} rejected`,
    requestId: order.clientOrderId,
    clientOrderId: order.clientOrderId,
  });
  if (
    outcomes.waiting.length > 0 ||
    outcomes.rejected.length > 0 ||
    outcomes.propRiskCapped.length > 0
  ) {
    notifyOrderRouteOutcome(store, outcomes, accountName);
  }
}

function groupRouteOutcomes(response: ExecutionOrderResponse): RouteOutcomeGroups {
  const queued = response.targets.filter(
    (target): target is QueuedTarget => target.status === "queued",
  );
  const waiting = response.targets.filter(
    (target): target is WaitingTarget => target.status === "waiting",
  );
  const propRiskCapped = queued.filter((target) =>
    target.warnings.includes("QUANTITY_CAPPED_BY_PROP_RISK"),
  );
  const rejected = response.targets.filter(
    (target): target is RejectedTarget =>
      target.status === "rejected" || target.status === "unavailable",
  );
  return {
    queued,
    waiting,
    propRiskCapped,
    rejected,
    accepted: queued.length + waiting.length,
  };
}

function updateDrawingRouteStatus(
  store: ExecutionStore,
  order: Mt5OrderRequest,
  accepted: boolean,
) {
  if (!order.drawingId) return;
  const drawing = store
    .get(drawingsAtom)
    .find((candidate) => candidate.id === order.drawingId);
  if (drawing?.execution?.clientCommandId !== order.clientOrderId) return;
  store.set(updateDrawingAtom, {
    id: drawing.id,
    patch: {
      execution: {
        ...drawing.execution,
        status: accepted ? "pending" : "rejected",
        updatedAt: Date.now(),
      },
    },
  });
}

function notifyOrderRouteOutcome(
  store: ExecutionStore,
  outcomes: RouteOutcomeGroups,
  accountName: (accountId: string) => string,
) {
  const accepted = outcomes.accepted;
  const rejected = outcomes.rejected;
  const waiting = outcomes.waiting;
  const propRiskCapped = outcomes.propRiskCapped;
  store.set(pushToastAtom, {
    title:
      rejected.length > 0 && accepted > 0
        ? "Order partially routed"
        : waiting.length > 0 && rejected.length === 0
          ? "Waiting for offline MT5"
          : propRiskCapped.length > 0
            ? "Risk Guard adjusted quantity"
            : "Order rejected",
    message: [
      ...propRiskCapped.map(
        (target) =>
          `${accountName(target.accountId)}: quantity was automatically reduced to the protected risk budget`,
      ),
      ...waiting.map(
        (target) =>
          `${accountName(target.accountId)}: open MT5 before ${new Date(target.expiresAtMs).toLocaleTimeString()}`,
      ),
      ...rejected.map(
        (target) => `${accountName(target.accountId)}: ${target.message}`,
      ),
    ].join(" · "),
    variant: accepted > 0 ? "warn" : "error",
  });
}

function handleOrderRouteFailure(
  error: unknown,
  order: Mt5OrderRequest,
  store: ExecutionStore,
) {
  updateDrawingRouteStatus(store, order, false);
  store.set(mt5PendingCommandsAtom, (commands) =>
    commands.map((command) =>
      command.id === order.clientOrderId
        ? { ...command, status: "rejected" }
        : command,
    ),
  );
  store.set(pushToastAtom, {
    title: "Order approval failed",
    message: userFacingErrorMessage(
      error,
      "The order was not accepted by the durable execution queue.",
    ),
    variant: "error",
  });
}
