"use client";
import { atom, getDefaultStore, useAtomValue } from "jotai";

/** Browser guest identity and the optional server-backed guest session state. */

export type AuthStatus =
  | "loading" // guest identity/session bootstrap is in flight
  | "anonymous" // no local identity is currently available
  | "authenticating" // retained for compatibility with older state consumers
  | "authed"; // guest workspace is active

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoUrl: string | null;
  isGuest: boolean;
}

// ── State atoms ────────────────────────────────────────────────────────────
export const authUserAtom = atom<AuthUser | null>(null);
export const authStatusAtom = atom<AuthStatus>("loading");
export const authErrorAtom = atom<string | null>(null);
/** True once the backend has established an isolated guest session. */
export const backendSessionAtom = atom<boolean>(false);
/** Distinguishes an in-flight guest bootstrap from a completed local fallback. */
export const backendSessionResolvedAtom = atom<boolean>(false);
/** True after the current identity's local reset or backend bootstrap is applied. */
export const workspaceReadyAtom = atom<boolean>(false);

// ── Write atoms (actions) ──────────────────────────────────────────────────
export const setAuthUserAtom = atom(null, (get, set, user: AuthUser | null) => {
  if (get(authUserAtom)?.uid !== user?.uid) {
    set(workspaceReadyAtom, false);
    set(backendSessionResolvedAtom, user === null);
    // Never let user-scoped stores reuse a previous browser principal during
    // the guest bootstrap transition.
    set(backendSessionAtom, false);
  }
  set(authUserAtom, user);
  set(authStatusAtom, user ? "authed" : "anonymous");
  if (user) set(authErrorAtom, null);
  else set(backendSessionAtom, false);
});

export const setAuthStatusAtom = atom(null, (_get, set, status: AuthStatus) => {
  set(authStatusAtom, status);
});

export const setAuthErrorAtom = atom(null, (_get, set, error: string | null) => {
  set(authErrorAtom, error);
});

export const setBackendSessionAtom = atom(null, (_get, set, ok: boolean) => {
  set(backendSessionAtom, ok);
});

export const setBackendSessionResolvedAtom = atom(
  null,
  (_get, set, resolved: boolean) => {
    set(backendSessionResolvedAtom, resolved);
  },
);

export const setWorkspaceReadyAtom = atom(null, (_get, set, ready: boolean) => {
  set(workspaceReadyAtom, ready);
});

// ── Combined state (compatibility hook) ────────────────────────────────────
interface AuthState {
  user: AuthUser | null;
  status: AuthStatus;
  error: string | null;
  backendSession: boolean;
}

const authCombinedAtom = atom<AuthState>((get) => ({
  user: get(authUserAtom),
  status: get(authStatusAtom),
  error: get(authErrorAtom),
  backendSession: get(backendSessionAtom),
}));

export function useAuthStore(): AuthState;
export function useAuthStore<T>(selector: (state: AuthState) => T): T;
export function useAuthStore<T>(
  selector?: (state: AuthState) => T,
): AuthState | T {
  const combined = useAtomValue(authCombinedAtom);
  if (!selector) return combined;
  return selector(combined);
}

export function getAuthState(): AuthState {
  return getDefaultStore().get(authCombinedAtom);
}
