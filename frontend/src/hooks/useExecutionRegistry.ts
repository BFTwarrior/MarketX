"use client";

import { useEffect } from "react";
import { getDefaultStore } from "jotai";
import { getExecutionAccounts } from "@/services/api/resources/executionApi";
import { useExecutionAccountState } from "@/hooks/useExecutionAccountState";
import { useExecutionAccountStatus } from "@/hooks/useExecutionAccountStatus";
import { useExecutionInstrumentCatalog } from "@/hooks/useExecutionInstrumentCatalog";
import { useExecutionRegistryBootstrap } from "@/hooks/useExecutionRegistryBootstrap";
import { createExecutionRuntimeHandlers } from "@/hooks/executionRuntimeHandlers";
import { setExecutionRuntimeHandlers } from "@/services/execution/runtime";
import { applyExecutionAccountsAtom } from "@/store/executionRegistryStore";

/** Hydrates the broker-neutral account registry through the authenticated BFF. */
export function useExecutionRegistry() {
  useExecutionRegistryBootstrap();
  useExecutionAccountStatus();
  useExecutionInstrumentCatalog();
  useExecutionAccountState();
  useEffect(() => {
    setExecutionRuntimeHandlers(createExecutionRuntimeHandlers());
    return () => setExecutionRuntimeHandlers(null);
  }, []);
}

/** Test helper for forcing a registry refresh without mounting React. */
export async function refreshExecutionRegistryForTests(): Promise<void> {
  const accounts = await getExecutionAccounts();
  getDefaultStore().set(applyExecutionAccountsAtom, accounts);
}
