import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { firebaseAdminConfigured, getFirebaseAdminAuth } from "./firebaseAdmin";

export const MAX_PUSH_TOKEN_LENGTH = 4096;
export const MAX_PUSH_ALERTS = 500;

export interface FirebaseIdTokenVerifier {
  verifyIdToken(
    idToken: string,
    checkRevoked?: boolean,
  ): Promise<{ uid?: string | null }>;
}

export async function verifyFirebaseUserToken(
  token: string,
  verifier: FirebaseIdTokenVerifier,
): Promise<string | null> {
  try {
    // Signature/issuer/audience/expiry validation remains enabled. Omitting
    // checkRevoked avoids an additional Firebase Auth network request on every
    // push route; the canonical Go API uses the same bounded JWT validation.
    const decoded = await verifier.verifyIdToken(token);
    return decoded.uid || null;
  } catch {
    return null;
  }
}

/** Verify a push request using a legacy Firebase token or the server guest cookie. */
export async function requirePushUser(req: NextRequest): Promise<string | null> {
  const authorization = req.headers.get("authorization") ?? "";
  if (authorization.startsWith("Bearer ") && firebaseAdminConfigured()) {
    const token = authorization.slice(7).trim();
    if (token && token.length <= 16_384) {
      const firebaseUser = await verifyFirebaseUserToken(token, getFirebaseAdminAuth());
      if (firebaseUser) return firebaseUser;
    }
  }
  return verifyBackendCookie(req);
}

async function verifyBackendCookie(req: NextRequest): Promise<string | null> {
  const rawOrigin = req.headers.get("origin");
  if (!rawOrigin) return null;
  try {
    const origin = new URL(rawOrigin);
    if (
      origin.origin !== req.nextUrl.origin ||
      origin.pathname !== "/" ||
      origin.search ||
      origin.hash ||
      origin.username ||
      origin.password
    ) return null;
  } catch {
    return null;
  }

  const accessToken = req.cookies.get("access_token")?.value ?? "";
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(accessToken)) {
    return null;
  }

  const backendBase = (
    process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "http://localhost:8080"
  ).replace(/\/+$/, "");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4_000);
  try {
    const response = await fetch(`${backendBase}/api/v1/auth/me`, {
      method: "GET",
      headers: { Cookie: `access_token=${accessToken}` },
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const body = (await response.json().catch(() => null)) as { id?: unknown } | null;
    return typeof body?.id === "string" && body.id ? body.id : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export function validPushToken(value: unknown): value is string {
  return typeof value === "string" && value.length >= 16 && value.length <= MAX_PUSH_TOKEN_LENGTH;
}

/** Constant-time comparison for server-to-server route credentials. */
export function secretMatches(provided: string | null, expected: string | undefined): boolean {
  if (!expected || !provided) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}
