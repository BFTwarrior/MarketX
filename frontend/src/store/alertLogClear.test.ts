import { getDefaultStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backendSessionAtom } from "./authStore";
import { alertLogSnapshotKey, STORAGE_KEY, type Alert, type AlertHistoryEntry } from "./alertModel";
import { clearedAlertLogKeysAtom } from "./alertState";
import {
  alertsAtom,
  clearHistoryAtom,
  deleteAlertAtom,
  expiredAlertsAtom,
  historyAtom,
  hydrateAtom,
  resetAlertsToDefaultsAtom,
  triggeredAlertsAtom,
} from "./alertStore";
import { clearAlertHistory, deleteAlert } from "@/services/api/resources/alertsApi";

vi.mock("@/services/api/resources/alertsApi", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/services/api/resources/alertsApi")>(),
  clearAlertHistory: vi.fn().mockResolvedValue(undefined),
  deleteAlert: vi.fn().mockResolvedValue(undefined),
}));

const active = {
  id: "active",
  symbol: "BINANCE:BTCUSDT",
  condition: "above",
  price: 100,
  status: "active",
  enabled: true,
  createdAt: 1_700_000_000,
  updatedAt: 1_700_000_000,
  expiryKind: "never",
  expiresAt: null,
  message: "",
} as Alert;
const triggered = {
  ...active,
  id: "triggered",
  status: "triggered",
  triggeredAt: 1_700_000_100,
} as Alert;
const expired = {
  ...active,
  id: "expired",
  status: "expired",
  expiredAt: 1_700_000_200,
} as Alert;
const event: AlertHistoryEntry = {
  id: "event",
  alertId: triggered.id,
  symbol: triggered.symbol,
  condition: "above",
  targetPrice: 100,
  triggerPrice: 101,
  triggerTime: triggered.triggeredAt!,
};

const store = getDefaultStore();

beforeEach(() => {
  store.set(backendSessionAtom, false);
  store.set(resetAlertsToDefaultsAtom);
  vi.clearAllMocks();
});

afterEach(() => {
  store.set(backendSessionAtom, false);
  store.set(resetAlertsToDefaultsAtom);
});

describe("clear alert log", () => {
  it("preserves every alert, persists cleared log markers, and never deletes an alert", async () => {
    store.set(alertsAtom, [active]);
    store.set(triggeredAlertsAtom, [triggered]);
    store.set(expiredAlertsAtom, [expired]);
    store.set(historyAtom, [event]);
    store.set(backendSessionAtom, true);

    store.set(clearHistoryAtom);

    expect(store.get(alertsAtom)).toEqual([active]);
    expect(store.get(triggeredAlertsAtom)).toEqual([triggered]);
    expect(store.get(expiredAlertsAtom)).toEqual([expired]);
    expect(store.get(historyAtom)).toEqual([]);
    const keys = store.get(clearedAlertLogKeysAtom);
    expect(keys).toEqual(expect.arrayContaining([
      alertLogSnapshotKey("triggered", triggered),
      alertLogSnapshotKey("expired", expired),
      JSON.stringify(["history", event.id]),
    ]));
    expect(deleteAlert).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(clearAlertHistory).toHaveBeenCalledOnce());

    store.set(clearedAlertLogKeysAtom, []);
    store.set(triggeredAlertsAtom, []);
    store.set(expiredAlertsAtom, []);
    store.set(hydrateAtom);
    expect(store.get(clearedAlertLogKeysAtom)).toEqual(keys);
    expect(store.get(triggeredAlertsAtom).map((alert) => alert.id)).toEqual(["triggered"]);
    expect(store.get(expiredAlertsAtom).map((alert) => alert.id)).toEqual(["expired"]);
    expect(window.localStorage.getItem(STORAGE_KEY)).not.toBeNull();
  });

  it("clears local log markers on workspace reset", () => {
    store.set(triggeredAlertsAtom, [triggered]);
    store.set(historyAtom, [event]);
    store.set(clearHistoryAtom);
    expect(store.get(clearedAlertLogKeysAtom)).not.toEqual([]);

    store.set(resetAlertsToDefaultsAtom);
    store.set(hydrateAtom);

    expect(store.get(clearedAlertLogKeysAtom)).toEqual([]);
    expect(store.get(triggeredAlertsAtom)).toEqual([]);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("retains the independent alert deletion operation", async () => {
    store.set(triggeredAlertsAtom, [triggered]);
    store.set(backendSessionAtom, true);

    store.set(deleteAlertAtom, triggered.id);

    expect(store.get(triggeredAlertsAtom)).toEqual([]);
    await vi.waitFor(() => expect(deleteAlert).toHaveBeenCalledWith(triggered.id));
  });
});
