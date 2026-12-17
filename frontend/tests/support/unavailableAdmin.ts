// The verifier is injected by the caller. Any attempt to use the admin SDK
// in a frontend unit test must fail instead of reading machine credentials.
function unavailable(): never {
  throw new Error("Unexpected Firebase Admin call in a frontend unit test");
}

interface TestApp { readonly projectId: string }

export function getApps(): readonly TestApp[] { return unavailable(); }
export function getApp(): TestApp { return unavailable(); }
export function cert(_options: {
  projectId?: string;
  clientEmail?: string;
  privateKey: string;
}): object { return unavailable(); }
export function initializeApp(_options: { credential: object }): TestApp { return unavailable(); }
export function getAuth(_app: TestApp): import("../../src/server/requestSecurity").FirebaseIdTokenVerifier {
  return unavailable();
}
export function getMessaging(_app: TestApp): {
  send(message: {
    token: string;
    data: Record<string, string>;
    webpush: { headers: Record<string, string>; fcmOptions: { link: string } };
  }): Promise<string>;
} { return unavailable(); }
