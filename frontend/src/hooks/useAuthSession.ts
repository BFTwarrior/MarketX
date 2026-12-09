"use client";

import { useEffect } from "react";
import { getDefaultStore } from "jotai";
import { ensureGuestSession, backendAuthConfigured } from "@/services/auth/authClient";
import {
  setAuthErrorAtom,
  setBackendSessionResolvedAtom,
  setAuthUserAtom,
  setBackendSessionAtom,
  type AuthUser,
} from "@/store/authStore";
import { logAtom } from "@/store/uiStore";
import { reportFrontendError } from "@/services/feedback/errorReporter";
import { runtimeLogMessage, type RuntimeLogContext } from "@/services/feedback/runtimeLogs";

const LOCAL_GUEST_KEY = "marketlens.guest.id.v1";

function localGuestID(): string {
  if (typeof window === "undefined") return "guest-local";
  try {
    const existing = window.localStorage.getItem(LOCAL_GUEST_KEY);
    if (existing) return existing;
    const created = `guest-local-${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(LOCAL_GUEST_KEY, created);
    return created;
  } catch {
    return `guest-local-${globalThis.crypto?.randomUUID?.() ?? "session"}`;
  }
}

function guestUser(uid: string): AuthUser {
  return {
    uid,
    email: null,
    displayName: "Guest",
    photoUrl: null,
    isGuest: true,
  };
}

/** Silently bootstraps a server-owned guest session; offline charts stay local. */
export function useAuthSession(): void {
  useEffect(() => {
    const store = getDefaultStore();
    store.set(setAuthUserAtom, guestUser(localGuestID()));

    function record(level: "info" | "warn", context: RuntimeLogContext) {
      store.set(logAtom, level, runtimeLogMessage(context), context);
    }

    const onOffline = () => record("warn", { event: "network.offline" });
    const onOnline = () => record("info", { event: "network.online" });
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    function stopNetworkMonitoring() {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    }
    if (!navigator.onLine) onOffline();

    if (!backendAuthConfigured()) {
      store.set(setBackendSessionAtom, false);
      store.set(setBackendSessionResolvedAtom, true);
      store.set(setAuthErrorAtom, "The backend workspace is unavailable; using local data.");
      record("info", { event: "workspace.local-only" });
      return stopNetworkMonitoring;
    }

    record("info", { event: "workspace.connecting" });
    let cancelled = false;
    let retryTimer: number | undefined;
    let retryAttempt = 0;
    const bootstrap = async () => {
      try {
        const result = await ensureGuestSession();
        if (cancelled) return;
        if (!result?.user?.id) throw new Error("Guest session response is incomplete.");
        store.set(setAuthUserAtom, {
          uid: result.user.id,
          email: null,
          displayName: "Guest",
          photoUrl: null,
          isGuest: true,
        });
        store.set(setBackendSessionAtom, true);
        store.set(setBackendSessionResolvedAtom, true);
        store.set(setAuthErrorAtom, null);
        record("info", {
          event: retryAttempt === 0 ? "workspace.connected" : "workspace.recovered",
          attempt: retryAttempt + 1,
        });
      } catch (error) {
        if (cancelled) return;
        store.set(setBackendSessionAtom, false);
        store.set(setBackendSessionResolvedAtom, true);
        store.set(setAuthErrorAtom, "The backend workspace is unavailable; using local data.");
        const delay = Math.min(60_000, 5_000 * 2 ** retryAttempt);
        if (retryAttempt === 0) {
          reportFrontendError(error, {
            title: "Guest workspace bootstrap failed",
            logPrefix: "Guest workspace bootstrap failed; using local guest data",
            runtimeLog: { event: "workspace.local-fallback", attempt: 1, retryInMs: delay },
          });
        }
        retryAttempt += 1;
        retryTimer = window.setTimeout(() => void bootstrap(), delay);
      }
    };
    void bootstrap();

    return () => {
      cancelled = true;
      stopNetworkMonitoring();
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
    };
  }, []);
}
