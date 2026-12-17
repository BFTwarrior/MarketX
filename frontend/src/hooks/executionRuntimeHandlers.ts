import { getDefaultStore } from "jotai";
import type {
  ExecutionClientCommandPayload,
  ExecutionCommandSender,
} from "@/services/execution/runtime";
import { selectedExecutionAccountAtom } from "@/store/executionRegistryStore";
import { sendLifecycleCommands } from "@/hooks/executionRuntimeLifecycle";
import { sendOrder } from "@/hooks/executionOrderRouting";
import type { Mt5OrderRequest } from "@/types/mt5";

type ExecutionStore = ReturnType<typeof getDefaultStore>;

export function createExecutionRuntimeHandlers(
  store = getDefaultStore(),
): {
  send: ExecutionCommandSender;
  connect: () => void;
  disconnect: () => void;
} {
  return {
    send: (type: string, payload: ExecutionClientCommandPayload) =>
      sendExecutionCommand(store, type, payload),
    connect: () => undefined,
    disconnect: () => undefined,
  };
}

function sendExecutionCommand(
  store: ExecutionStore,
  type: string,
  payload: ExecutionClientCommandPayload,
): ReturnType<ExecutionCommandSender> {
  const selectedAccount = store.get(selectedExecutionAccountAtom);
  if (!selectedAccount || selectedAccount.venueKind !== "metatrader5") {
    return null;
  }
  if (type !== "order.place") {
    return sendLifecycleCommands(type, payload, selectedAccount, store);
  }
  return sendOrder(payload as Mt5OrderRequest, selectedAccount, store);
}
