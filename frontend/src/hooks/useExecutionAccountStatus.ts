"use client";

import { useEffect } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { backendSessionAtom } from "@/store/authStore";
import {
  mt5AccountAtom,
  mt5LastHeartbeatAtom,
  mt5StatusAtom,
} from "@/store/mt5Store";
import { selectedExecutionAccountAtom } from "@/store/executionRegistryStore";

export function useExecutionAccountStatus() {
  const selected = useAtomValue(selectedExecutionAccountAtom);
  const setMt5Account = useSetAtom(mt5AccountAtom);
  const setMt5Status = useSetAtom(mt5StatusAtom);
  const setLastHeartbeat = useSetAtom(mt5LastHeartbeatAtom);
  const backendSession = useAtomValue(backendSessionAtom);

  useEffect(() => {
    if (
      !backendSession ||
      !selected ||
      selected.venueKind !== "metatrader5"
    ) {
      setMt5Account(null);
      setMt5Status("disabled");
      setLastHeartbeat(null);
      return;
    }
    const updatedAt = selected.updatedAt ?? 0;
    const fresh = Date.now() - updatedAt < 30_000;
    const connected = backendSession && selected.status === "ready" && fresh;
    setMt5Status(connected ? "connected" : selected.status === "offline" ? "disconnected" : "stale");
    setLastHeartbeat(updatedAt || null);
    setMt5Account({
      accountId: selected.id,
      broker: selected.brokerCode,
      server: selected.server ?? "",
      mode:
        selected.mode === "live" || selected.mode === "demo"
          ? selected.mode
          : "unknown",
      currency: selected.currency,
      balance: selected.balance ?? 0,
      equity: selected.equity ?? 0,
      margin: 0,
      freeMargin: 0,
      leverage: 0,
      tradeAllowed: connected && selected.tradeAllowed,
      updatedAt,
    });
  }, [backendSession, selected, setLastHeartbeat, setMt5Account, setMt5Status]);
}
