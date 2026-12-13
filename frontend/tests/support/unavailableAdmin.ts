// The verifier is injected by the caller. Any attempt to use the admin SDK
// in a frontend unit test must fail instead of reading machine credentials.
function unavailable(): never {
  throw new Error("Unexpected Firebase Admin call in a frontend unit test");
}

export {
  unavailable as cert,
  unavailable as getApp,
  unavailable as getApps,
  unavailable as initializeApp,
  unavailable as getAuth,
  unavailable as getMessaging,
};
