import { listPushDevices } from "./pushAlertStore";
import { firebaseAdminConfigured } from "./firebaseAdmin";
import type {
  EvaluationResult,
  ExternalDeliveryCache,
} from "./pushAlertEvaluationModel";
import { evaluatePushDevice } from "./pushAlertDeviceEvaluation";
import {
  loadCurrentPrices,
  loadEvaluationDevices,
  prepareDeviceSnapshot,
} from "./pushAlertEvaluationSnapshot";

export async function runPushAlertEvaluation(
  options: { debug?: boolean },
): Promise<EvaluationResult> {
  const result: EvaluationResult = {
    devices: 0,
    alerts: 0,
    triggered: 0,
    expired: 0,
    skipped: 0,
    errors: [],
  };
  if (options.debug) result.debug = [];

  const canSendFirebase = firebaseAdminConfigured();
  const externalCache: ExternalDeliveryCache = new Map();
  const devices = await listPushDevices();
  result.devices = devices.length;

  const evaluationDevices = await loadEvaluationDevices(devices, result);
  const prices = await loadCurrentPrices(evaluationDevices, result);
  const now = Date.now();
  for (const evaluationDevice of evaluationDevices) {
    const snapshot = prepareDeviceSnapshot(evaluationDevice);
    await evaluatePushDevice({
      device: evaluationDevice.device,
      snapshot,
      prices,
      now,
      result,
      canSendFirebase,
      externalCache,
    });
  }
  return result;
}
