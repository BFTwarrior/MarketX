import { getDefaultStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backendSessionAtom } from "./authStore";
import {
  alertsAtom,
  expiredAlertsAtom,
  expireAlertAtom,
  historyAtom,
  resetAlertAtom,
  resetAlertsToDefaultsAtom,
  triggerAlertAtom,
  triggeredAlertsAtom,
  type Alert,
} from "./alertStore";
import { triggerAlert } from "@/services/api/resources/alertsApi";

vi.mock("@/services/api/resources/alertsApi", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/services/api/resources/alertsApi")>(),
  triggerAlert: vi.fn(),
}));

const store = getDefaultStore();
const fixture = {
  id: "alert",
  symbol: "BINANCE:BTCUSDT",
  condition: "above",
  price: 100,
  status: "active",
  enabled: true,
  createdAt: 1_700_000_000,
  updatedAt: 1_700_000_000,
  armingRevision: 1,
  recurring: false,
} as Alert;

beforeEach(() => {
  store.set(backendSessionAtom, false);
  store.set(resetAlertsToDefaultsAtom);
  vi.clearAllMocks();
});

afterEach(() => {
  store.set(backendSessionAtom, false);
  store.set(resetAlertsToDefaultsAtom);
});

describe("alert lifecycle exports", () => {
  it("moves a one-time alert through trigger and rearm with its history intact", async () => {
    store.set(alertsAtom, [fixture]);

    const result = await store.set(triggerAlertAtom, fixture.id, 101, 1_700_000_100_000);

    expect(result.status).toBe("committed");
    expect(store.get(alertsAtom)).toEqual([]);
    expect(store.get(triggeredAlertsAtom)).toHaveLength(1);
    expect(store.get(historyAtom)).toHaveLength(1);
    store.set(resetAlertAtom, fixture.id);
    expect(store.get(triggeredAlertsAtom)).toEqual([]);
    expect(store.get(alertsAtom)[0].status).toBe("active");
    expect(store.get(historyAtom)).toHaveLength(1);
  });

  it("expires and rearms a scheduled alert", () => {
    store.set(alertsAtom, [fixture]);

    store.set(expireAlertAtom, fixture.id, 1_700_000_100_000, "schedule");
    expect(store.get(alertsAtom)).toEqual([]);
    expect(store.get(expiredAlertsAtom)).toHaveLength(1);
    store.set(resetAlertAtom, fixture.id);
    expect(store.get(expiredAlertsAtom)).toEqual([]);
    expect(store.get(alertsAtom)[0].status).toBe("active");
  });

  it("preserves a newer edit while a trigger request is in flight", async () => {
    let resolveTrigger!: (value: Awaited<ReturnType<typeof triggerAlert>>) => void;
    vi.mocked(triggerAlert).mockImplementation(() => new Promise((resolve) => {
      resolveTrigger = resolve as (value: Awaited<ReturnType<typeof triggerAlert>>) => void;
    }));
    store.set(alertsAtom, [fixture]);
    store.set(backendSessionAtom, true);

    const pending = store.set(triggerAlertAtom, fixture.id, 101, 1_700_000_100_000);
    await vi.waitFor(() => expect(triggerAlert).toHaveBeenCalledOnce());
    const edited = { ...fixture, armingRevision: 2, price: 110 };
    store.set(alertsAtom, [edited]);
    resolveTrigger({
      event: {
        id: "accepted-before-edit", alertId: fixture.id, symbol: fixture.symbol,
        condition: fixture.condition, targetPrice: fixture.price, triggerPrice: 101,
        triggeredAt: new Date(1_700_000_100_000).toISOString(), delivered: true, armingRevision: 1,
      },
    });
    const result = await pending;

    expect(result.status).toBe("committed");
    expect(store.get(alertsAtom)).toEqual([edited]);
    expect(store.get(triggeredAlertsAtom)).toEqual([]);
    expect(store.get(historyAtom)).toEqual([]);
  });
});
