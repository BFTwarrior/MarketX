import { getDefaultStore } from "jotai";
import { getExecutionAccountState } from "@/services/api/resources/executionApi";
import {
  isTerminalExecutionOutcome,
  presentExecutionOutcome,
} from "@/services/execution/outcomePresentation";
import {
  addMt5LogAtom,
  mt5PendingCommandsAtom,
} from "@/store/mt5Store";
import { pushToastAtom } from "@/store/toastStore";

type ExecutionAccountState = Awaited<ReturnType<typeof getExecutionAccountState>>;
type ExecutionOutcome = NonNullable<ExecutionAccountState["commandOutcomes"]>[number];
type ExecutionStore = ReturnType<typeof getDefaultStore>;

export function syncPendingCommandStatuses(
  store: ExecutionStore,
  outcomes: ExecutionOutcome[],
) {
  store.set(mt5PendingCommandsAtom, (commands) =>
    commands.map((command) => {
      const related = outcomes.filter(
        (outcome) =>
          outcome.commandId === command.id ||
          outcome.parentCommandId === command.id ||
          outcome.parentCommandId.startsWith(`${command.id}:`),
      );
      if (related.length === 0) return command;
      const successful = related.filter((outcome) =>
        ["accepted", "partially_filled", "filled", "cancelled"].includes(
          outcome.status,
        ),
      ).length;
      const failed = related.filter((outcome) =>
        ["failed", "rejected"].includes(outcome.status),
      ).length;
      const unknown = related.some((outcome) => outcome.status === "unknown");
      const nonterminal = related.some((outcome) =>
        ["waiting", "ready", "queued", "submitted"].includes(outcome.status),
      );
      const status =
        failed > 0 && successful > 0
          ? "partial"
          : failed > 0
            ? "rejected"
            : unknown
              ? "unknown"
              : successful > 0 && !nonterminal
                ? "acked"
                : "sent";
      return status === command.status ? command : { ...command, status };
    }),
  );
}

export function recordTerminalExecutionOutcomes(
  store: ExecutionStore,
  outcomes: ExecutionOutcome[],
  accountId: string,
  accountLabel: string,
  mountedAt: number,
  seenOutcomeKeys: Set<string>,
) {
  for (const outcome of outcomes) {
    if (!isTerminalExecutionOutcome(outcome.status)) continue;
    const outcomeKey = `${outcome.commandId}:${outcome.status}:${outcome.updatedAtMs}`;
    if (seenOutcomeKeys.has(outcomeKey)) continue;
    seenOutcomeKeys.add(outcomeKey);
    const presentation = presentExecutionOutcome(outcome, accountLabel);
    store.set(addMt5LogAtom, {
      accountId,
      dedupeKey: outcomeKey,
      level: presentation.level,
      direction: "agent",
      type: `command.${outcome.status}`,
      message:
        outcome.message ??
        `${outcome.commandId} ${outcome.status} by ${accountLabel}`,
      requestId: outcome.commandId,
      clientOrderId: outcome.parentCommandId,
      time: outcome.updatedAtMs,
    });
    if (outcome.updatedAtMs >= mountedAt && presentation.toast) {
      store.set(pushToastAtom, presentation.toast);
    }
  }
}
