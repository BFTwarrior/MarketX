"use client";

import { useEffect } from "react";
import { getDefaultStore, useAtomValue } from "jotai";
import { getExecutionAccountState } from "@/services/api/resources/executionApi";
import { selectedExecutionAccountAtom } from "@/store/executionRegistryStore";
import {
  mt5PendingOrdersAtom,
  mt5PositionsAtom,
} from "@/store/mt5Store";
import { backendSessionAtom } from "@/store/authStore";
import { projectExecutionAccountState } from "@/hooks/executionAccountProjection";
import {
  recordTerminalExecutionOutcomes,
  syncPendingCommandStatuses,
} from "@/hooks/executionOutcomeSync";
import { syncPositionDrawingExecutions } from "@/hooks/executionDrawingSync";

const STATE_REFRESH_INTERVAL_MS = 2_000;

export function useExecutionAccountState() {
  const selected = useAtomValue(selectedExecutionAccountAtom);
  const selectedAccountId = selected?.id ?? null;
  const selectedAccountLabel = selected?.label ?? "MT5 account";
  const selectedVenueKind = selected?.venueKind ?? null;
  const backendSession = useAtomValue(backendSessionAtom);

  useEffect(() => {
    const store = getDefaultStore();
    if (
      !backendSession ||
      !selectedAccountId ||
      selectedVenueKind !== "metatrader5"
    ) {
      store.set(mt5PositionsAtom, []);
      store.set(mt5PendingOrdersAtom, []);
      return;
    }
    let cancelled = false;
    let running = false;
    const mountedAt = Date.now();
    const seenOutcomeKeys = new Set<string>();
    const accountId = selectedAccountId;
    const accountLabel = selectedAccountLabel;
    store.set(mt5PositionsAtom, []);
    store.set(mt5PendingOrdersAtom, []);
    const refresh = async () => {
      if (running || document.visibilityState === "hidden") return;
      running = true;
      try {
        const state = await getExecutionAccountState(accountId);
        if (cancelled || state.accountId !== accountId) return;
        const projected = projectExecutionAccountState(state);
        store.set(mt5PositionsAtom, projected.positions);
        store.set(mt5PendingOrdersAtom, projected.pendingOrders);
        const outcomes = state.commandOutcomes ?? [];
        syncPendingCommandStatuses(store, outcomes);
        recordTerminalExecutionOutcomes(
          store,
          outcomes,
          accountId,
          accountLabel,
          mountedAt,
          seenOutcomeKeys,
        );
        syncPositionDrawingExecutions(
          store,
          accountId,
          outcomes,
          projected.positions,
          projected.pendingOrders,
        );
      } catch {
        // Preserve the last broker snapshot during a transient read outage.
      } finally {
        running = false;
      }
    };
    void refresh();
    const interval = window.setInterval(refresh, STATE_REFRESH_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [
    backendSession,
    selectedAccountId,
    selectedAccountLabel,
    selectedVenueKind,
  ]);
}
