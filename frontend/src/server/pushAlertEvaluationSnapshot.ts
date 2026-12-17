import type {
  PushDeviceRecord,
  ServerPushAlert,
} from "@/types/pushAlerts";
import { fetchCanonicalActiveAlerts } from "./canonicalAlertSnapshot";
import {
  alertHasEnabledDestination,
  hasEnabledDestination,
  type DeviceEvaluationSnapshot,
  type EvaluationDevice,
  type EvaluationResult,
  type PriceSnapshot,
} from "./pushAlertEvaluationModel";
import { fetchCurrentPrice } from "./pushAlertPriceFeed";

async function loadCanonicalAlerts(params: {
  device: PushDeviceRecord;
  token: string;
  request: Promise<ServerPushAlert[]>;
  reportedSnapshotFailures: Set<string>;
  result: EvaluationResult;
}): Promise<EvaluationDevice> {
  try {
    const alerts = (await params.request).filter((alert) =>
      alertHasEnabledDestination(params.device, alert),
    );
    return { device: params.device, alerts, canonical: true };
  } catch (error) {
    if (!params.reportedSnapshotFailures.has(params.token)) {
      params.reportedSnapshotFailures.add(params.token);
      params.result.errors.push(
        `${params.device.token.slice(-8)}: canonical alert snapshot unavailable; using durable browser fallback (${error instanceof Error ? error.message : "request failed"}).`,
      );
    }
    return {
      device: params.device,
      alerts: params.device.alerts,
      canonical: false,
    };
  }
}

export async function loadEvaluationDevices(
  devices: PushDeviceRecord[],
  result: EvaluationResult,
): Promise<EvaluationDevice[]> {
  const reportedSnapshotFailures = new Set<string>();
  const canonicalByOwner = new Map<string, Promise<ServerPushAlert[]>>();
  return Promise.all(
    devices.map(async (device) => {
      const token = device.deliveryToken?.trim();
      if (!token || !hasEnabledDestination(device)) {
        return { device, alerts: device.alerts, canonical: false };
      }
      let request = canonicalByOwner.get(token);
      if (!request) {
        request = fetchCanonicalActiveAlerts(token);
        canonicalByOwner.set(token, request);
      }
      return loadCanonicalAlerts({
        device,
        token,
        request,
        reportedSnapshotFailures,
        result,
      });
    }),
  );
}

export async function loadCurrentPrices(
  evaluationDevices: EvaluationDevice[],
  result: EvaluationResult,
): Promise<Record<string, PriceSnapshot>> {
  const symbols = new Set<string>();
  for (const { device, alerts } of evaluationDevices) {
    if (!device.deliveryToken || !hasEnabledDestination(device)) continue;
    for (const alert of alerts) symbols.add(alert.symbol);
  }

  const prices: Record<string, PriceSnapshot> = {};
  await Promise.all(
    [...symbols].map(async (symbol) => {
      try {
        const price = await fetchCurrentPrice(symbol);
        if (price !== undefined) prices[symbol] = price;
      } catch (error) {
        result.errors.push(
          `${symbol}: ${error instanceof Error ? error.message : "price fetch failed"}`,
        );
      }
    }),
  );
  return prices;
}

export function prepareDeviceSnapshot(
  evaluationDevice: EvaluationDevice,
): DeviceEvaluationSnapshot {
  const alerts = [...evaluationDevice.alerts];
  const activeAlertIds = new Set(alerts.map((alert) => alert.id));
  const seenAlertIds = new Set(activeAlertIds);
  const authoritativeIds = evaluationDevice.canonical
    ? new Set(activeAlertIds)
    : undefined;
  for (const state of Object.values(evaluationDevice.device.alertState)) {
    const retained = state.pendingDelivery?.alert;
    if (retained && !seenAlertIds.has(retained.id)) {
      alerts.push(retained);
      seenAlertIds.add(retained.id);
    }
  }
  const retainedForDelivery = alerts.some(
    (alert) =>
      evaluationDevice.device.alertState[alert.id]?.pendingDelivery !==
      undefined,
  );
  return {
    alerts,
    activeAlertIds,
    authoritativeIds,
    retainedForDelivery,
  };
}
