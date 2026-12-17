import { afterEach, expect, test, vi } from "vitest";

const sdk = vi.hoisted(() => ({
  imported: vi.fn(), initialize: vi.fn(() => ({})),
  supported: vi.fn(async () => true), messaging: vi.fn(() => ({})),
}));

vi.mock("firebase/app", () => {
  sdk.imported();
  return { getApps: () => [], getApp: vi.fn(), initializeApp: sdk.initialize };
});
vi.mock("firebase/messaging", () => {
  sdk.imported();
  return {
    isSupported: sdk.supported, getMessaging: sdk.messaging, getToken: vi.fn(), deleteToken: vi.fn(),
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

test("a preview with no push configuration never loads either SDK", async () => {
  vi.stubEnv("NEXT_PUBLIC_FIREBASE_API_KEY", "");
  const client = await import("./client");
  expect(client.getFirebaseConfigStatus().configured).toBe(false);
  expect(await client.getFirebaseMessaging()).toBeNull();
  expect(sdk.imported).not.toHaveBeenCalled();
});

test("concurrent requests share one support check and one initialized app", async () => {
  for (const name of ["API_KEY", "PROJECT_ID", "APP_ID", "MESSAGING_SENDER_ID"]) {
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_" + name, "configured");
  }
  const client = await import("./client");
  const [a, b] = await Promise.all([client.getFirebaseMessaging(), client.getFirebaseMessaging()]);
  expect(a).not.toBeNull();
  expect(b).toBe(a);
  expect(sdk.supported).toHaveBeenCalledOnce();
  expect(sdk.initialize).toHaveBeenCalledOnce();
  expect(sdk.messaging).toHaveBeenCalledOnce();
});

test("a transient SDK initialization failure permits a later retry", async () => {
  for (const name of ["API_KEY", "PROJECT_ID", "APP_ID", "MESSAGING_SENDER_ID"]) {
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_" + name, "configured");
  }
  sdk.supported.mockRejectedValueOnce(new Error("initialization failed"));
  const client = await import("./client");
  expect(await client.getFirebaseMessaging()).toBeNull();
  expect(await client.getFirebaseMessaging()).not.toBeNull();
  expect(sdk.supported).toHaveBeenCalledTimes(2);
});
