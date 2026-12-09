"use client";

import { backendAuthConfigured, ensureGuestSession } from "@/services/api/resources/authApi";
import type { BackendUser } from "@/services/api/resources/authApi";

export { backendAuthConfigured, ensureGuestSession };
export type { BackendUser };

/** Ensure the current browser has a valid anonymous server session. */
export async function ensureCurrentBackendSession(): Promise<boolean> {
  if (!backendAuthConfigured()) return false;
  return Boolean(await ensureGuestSession());
}
