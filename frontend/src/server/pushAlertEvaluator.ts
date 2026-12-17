export { alertSignature } from "./pushAlertEvaluationModel";
import type { EvaluationResult } from "./pushAlertEvaluationModel";
import { runPushAlertEvaluation } from "./pushAlertEvaluationRun";

// Serializes evaluate calls within this process. PostgreSQL optimistic
// versions and canonical trigger idempotency protect cross-instance overlaps.
let inFlight: Promise<EvaluationResult> | null = null;

export function evaluatePushAlerts(
  options: { debug?: boolean } = {},
): Promise<EvaluationResult> {
  if (inFlight) return inFlight;
  const run = runPushAlertEvaluation(options).finally(() => {
    if (inFlight === run) inFlight = null;
  });
  inFlight = run;
  return run;
}
