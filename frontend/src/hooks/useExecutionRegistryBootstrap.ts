"use client";

import { useEffect } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  getExecutionAccountLayout,
  getExecutionRegistry,
} from "@/services/api/resources/executionApi";
import { loadTradeCopierPreferences } from "@/services/execution/copierPreferences";
import {
  applyExecutionAccountsAtom,
  applyExecutionConnectorCapabilitiesAtom,
  applyExecutionAccountLayoutAtom,
  applyCopyRoutesAtom,
  copyRoutesHydratedAtom,
  resetExecutionRegistryAtom,
} from "@/store/executionRegistryStore";
import { resetMt5SessionAtom } from "@/store/mt5Store";
import { backendSessionAtom, backendSessionResolvedAtom } from "@/store/authStore";

const REFRESH_INTERVAL_MS = 2_000;

export function useExecutionRegistryBootstrap() {
  useCopyRoutesHydration();
  useAccountRegistryRefresh();
}

function useCopyRoutesHydration() {
  const applyCopyRoutes = useSetAtom(applyCopyRoutesAtom);
  const copyRoutesHydrated = useAtomValue(copyRoutesHydratedAtom);
  const backendSession = useAtomValue(backendSessionAtom);
  const backendSessionResolved = useAtomValue(backendSessionResolvedAtom);

  useEffect(() => {
    if (!backendSession || !backendSessionResolved || copyRoutesHydrated) return;
    let cancelled = false;
    void loadTradeCopierPreferences()
      .then((routes) => {
        if (!cancelled) applyCopyRoutes(routes);
      })
      .catch(() => {
        // Keep routing fail-closed until user-owned preferences can be loaded.
      });
    return () => {
      cancelled = true;
    };
  }, [applyCopyRoutes, backendSession, backendSessionResolved, copyRoutesHydrated]);
}

function useAccountRegistryRefresh() {
  const applyAccounts = useSetAtom(applyExecutionAccountsAtom);
  const applyConnectorCapabilities = useSetAtom(
    applyExecutionConnectorCapabilitiesAtom,
  );
  const applyAccountLayout = useSetAtom(applyExecutionAccountLayoutAtom);
  const resetExecutionRegistry = useSetAtom(resetExecutionRegistryAtom);
  const resetMt5Session = useSetAtom(resetMt5SessionAtom);
  const backendSession = useAtomValue(backendSessionAtom);
  const backendSessionResolved = useAtomValue(backendSessionResolvedAtom);

  useEffect(() => {
    // Auth bootstrap and the execution registry mount together. Wait for the
    // httpOnly backend session instead of creating an avoidable initial 401.
    if (!backendSession) {
      resetExecutionRegistry();
      resetMt5Session();
      return;
    }
    if (!backendSessionResolved) return;
    let cancelled = false;
    let running = false;
    const refresh = async () => {
      if (running || document.visibilityState === "hidden") return;
      running = true;
      try {
        const [registry, layout] = await Promise.all([
          getExecutionRegistry(),
          getExecutionAccountLayout(),
        ]);
        if (!cancelled) {
          applyAccounts(registry.accounts);
          applyConnectorCapabilities({
            mt5Managed: registry.connectors?.mt5Managed === true,
          });
          applyAccountLayout(layout);
        }
      } catch {
        // Preserve the last known registry during a transient BFF/gateway
        // outage. Account freshness drives status below; no order is unlocked
        // merely because a previous fetch succeeded.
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
  }, [
    applyAccountLayout,
    applyAccounts,
    applyConnectorCapabilities,
    backendSession,
    backendSessionResolved,
    resetExecutionRegistry,
    resetMt5Session,
  ]);
}
