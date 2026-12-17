"use client";

import { useEffect } from "react";
import { getDefaultStore, useAtomValue } from "jotai";
import { getExecutionInstruments } from "@/services/api/resources/executionApi";
import {
  projectExecutionInstrumentsToMt5Symbols,
  retainStableMt5SymbolCatalog,
} from "@/services/execution/instrumentProjection";
import { selectedExecutionAccountAtom } from "@/store/executionRegistryStore";
import { mt5SymbolInfoAtom } from "@/store/mt5Store";
import { backendSessionAtom } from "@/store/authStore";

const REFRESH_INTERVAL_MS = 2_000;

export function useExecutionInstrumentCatalog() {
  const selected = useAtomValue(selectedExecutionAccountAtom);
  const selectedAccountId = selected?.id ?? null;
  const selectedVenueKind = selected?.venueKind ?? null;
  const backendSession = useAtomValue(backendSessionAtom);

  useEffect(() => {
    const store = getDefaultStore();
    store.set(mt5SymbolInfoAtom, {});
    if (
      !backendSession ||
      !selectedAccountId ||
      selectedVenueKind !== "metatrader5"
    ) {
      return;
    }
    let cancelled = false;
    let running = false;
    const accountId = selectedAccountId;
    const refresh = async () => {
      if (running || document.visibilityState === "hidden") return;
      running = true;
      try {
        const registry = await getExecutionInstruments(accountId);
        if (cancelled || registry.accountId !== accountId) return;
        const projected = projectExecutionInstrumentsToMt5Symbols(registry);
        store.set(mt5SymbolInfoAtom, (current) =>
          retainStableMt5SymbolCatalog(current, projected),
        );
      } catch {
        // Preserve the current account's last safe catalog during a transient
        // read outage. Account changes clear it before any new request starts.
      } finally {
        running = false;
      }
    };
    void refresh();
    const interval = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [backendSession, selectedAccountId, selectedVenueKind]);
}
