import { bootstrapGuestSession, isBackendApiConfigured } from "../client";

export interface BackendUser {
  id: string;
  email?: string | null;
  displayName: string | null;
  photoUrl: string | null;
  isGuest: boolean;
  createdAt: string;
}

export interface GuestSessionResult {
  user: BackendUser;
  isNewUser: false;
}

export function backendAuthConfigured(): boolean {
  return isBackendApiConfigured();
}

/** Establish or reuse the server-owned guest principal through HttpOnly cookies. */
export async function ensureGuestSession(): Promise<GuestSessionResult | null> {
  if (!backendAuthConfigured()) return null;
  return bootstrapGuestSession<GuestSessionResult>();
}
