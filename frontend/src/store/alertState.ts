import { atom } from "jotai";
import {
  DEFAULT_SETTINGS,
  type Alert,
  type AlertHistoryEntry,
  type AlertSettings,
} from "./alertModel";

/**
 * Base alert state atoms.
 *
 * Split out of `alertStore.ts` so the persistence and remote-sync layers can
 * import the state they read without importing the store's actions - keeping the
 * dependency arrow pointing one way (actions -> state, never state -> actions).
 *
 * No `"use client"` here: every consumer is already a client module, so the
 * directive would be a no-op (the same reasoning that removed it from
 * layoutStore.ts).
 */
export const alertsAtom = atom<Alert[]>([]);
export const triggeredAlertsAtom = atom<Alert[]>([]);
export const expiredAlertsAtom = atom<Alert[]>([]);
export const historyAtom = atom<AlertHistoryEntry[]>([]);
export const clearedAlertLogKeysAtom = atom<string[]>([]);
export const settingsAtom = atom<AlertSettings>(DEFAULT_SETTINGS);
export const selectedAlertIdAtom = atom<string | null>(null);
export const editingAlertIdAtom = atom<string | null>(null);
