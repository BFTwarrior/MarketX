import { submitExecutionCommand } from "@/services/api/resources/executionApi";
import {
  buildCancelOrderCommand,
  buildClosePositionCommand,
  buildModifyPositionCommand,
} from "@/services/execution/lifecycleCommands";
import type { ExecutionClientCommandPayload } from "@/services/execution/runtime";
import {
  addMt5LogAtom,
  mt5PendingCommandsAtom,
  mt5PositionsAtom,
} from "@/store/mt5Store";
import { pushToastAtom } from "@/store/toastStore";
import { getDefaultStore } from "jotai";
import type { ExecutionAccountSummary } from "@/types/execution";
import type {
  Mt5CancelRequest,
  Mt5CloseAllRequest,
  Mt5CloseRequest,
  Mt5ModifyRequest,
} from "@/types/mt5";

type ExecutionStore = ReturnType<typeof getDefaultStore>;
type SelectedExecutionAccount = ExecutionAccountSummary;
type LifecycleSubmission = {
  clientCommandId: string;
  commands: Record<string, unknown>[];
};

export function sendLifecycleCommands(
  type: string,
  payload: ExecutionClientCommandPayload,
  selectedAccount: SelectedExecutionAccount,
  store: ExecutionStore,
): string | null {
  const submission = buildLifecycleSubmission(
    type,
    payload,
    selectedAccount,
    store,
  );
  if (!submission) return null;
  void Promise.allSettled(submission.commands.map(submitExecutionCommand)).then(
    (results) =>
      recordLifecycleSubmissionResults(
        type,
        submission.clientCommandId,
        results,
        store,
      ),
  );
  return submission.clientCommandId;
}

function buildLifecycleSubmission(
  type: string,
  payload: ExecutionClientCommandPayload,
  selectedAccount: SelectedExecutionAccount,
  store: ExecutionStore,
): LifecycleSubmission | null {
  let clientCommandId = "";
  let commands: Record<string, unknown>[] = [];
  try {
    if (type === "order.close") {
      const request = payload as Mt5CloseRequest;
      clientCommandId = request.clientOrderId;
      commands = [buildClosePositionCommand(selectedAccount.id, request)];
    } else if (type === "order.modify") {
      const request = payload as Mt5ModifyRequest;
      clientCommandId = request.clientOrderId;
      commands = [buildModifyPositionCommand(selectedAccount.id, request)];
    } else if (type === "order.cancel") {
      const request = payload as Mt5CancelRequest;
      clientCommandId = request.clientOrderId;
      commands = [buildCancelOrderCommand(selectedAccount.id, request)];
    } else if (type === "order.closeAll") {
      const request = payload as Mt5CloseAllRequest;
      clientCommandId = request.clientOrderId;
      const positions = store
        .get(mt5PositionsAtom)
        .filter(
          (position) =>
            (!request.chartSymbol || position.symbol === request.chartSymbol) &&
            (!request.side || position.side === request.side),
        );
      commands = positions.map((position) =>
        buildClosePositionCommand(selectedAccount.id, {
          clientOrderId: `${request.clientOrderId}:${position.ticket}`,
          ticket: position.ticket,
          deviationPoints: request.deviationPoints,
        }),
      );
      if (commands.length === 0) return null;
    } else {
      return null;
    }
  } catch {
    return null;
  }
  return { clientCommandId, commands };
}

function recordLifecycleSubmissionResults(
  type: string,
  clientCommandId: string,
  results: PromiseSettledResult<Awaited<ReturnType<typeof submitExecutionCommand>>>[],
  store: ExecutionStore,
) {
  const accepted = results.filter((result) => result.status === "fulfilled").length;
  const rejected = results.length - accepted;
  store.set(mt5PendingCommandsAtom, (pending) =>
    pending.map((command) =>
      command.id === clientCommandId
        ? { ...command, status: accepted > 0 ? "acked" : "rejected" }
        : command,
    ),
  );
  store.set(addMt5LogAtom, {
    level: rejected > 0 ? "warn" : "info",
    direction: "gateway",
    type,
    message: `${accepted} queued, ${rejected} rejected`,
    requestId: clientCommandId,
    clientOrderId: clientCommandId,
  });
  if (rejected > 0) {
    store.set(pushToastAtom, {
      title: accepted > 0 ? "Command partially queued" : "Command rejected",
      message:
        "One or more broker-account commands were not accepted by the durable queue.",
      variant: accepted > 0 ? "warn" : "error",
    });
  }
}
