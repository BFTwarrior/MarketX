import type { Messaging } from "firebase/messaging";

export interface FirebaseClientConfigStatus {
  configured: boolean;
  missing: string[];
}

const FIREBASE_CONFIG = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
};

const REQUIRED_CONFIG: Array<keyof typeof FIREBASE_CONFIG> = [
  "apiKey",
  "projectId",
  "appId",
  "messagingSenderId",
];

let messagingPromise: Promise<Messaging | null> | null = null;

export function getFirebaseConfigStatus(): FirebaseClientConfigStatus {
  const missing = REQUIRED_CONFIG.filter((key) => !FIREBASE_CONFIG[key]);
  return { configured: missing.length === 0, missing };
}

export function getFirebaseVapidKey(): string {
  return process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ?? "";
}

async function initializeMessaging(): Promise<Messaging | null> {
  const { getMessaging, isSupported } = await import("firebase/messaging");
  if (!(await isSupported())) return null;
  const { getApps, getApp, initializeApp } = await import("firebase/app");
  const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
  return getMessaging(app);
}

export async function getFirebaseMessaging(): Promise<Messaging | null> {
  if (typeof window === "undefined") return null;
  const config = getFirebaseConfigStatus();
  if (!config.configured) return null;

  if (!messagingPromise) {
    messagingPromise = initializeMessaging().catch(() => {
      messagingPromise = null;
      return null;
    });
  }
  return messagingPromise;
}
