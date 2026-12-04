export interface HistoryRefreshRetryDecision {
  delayMs: number | null;
  terminalFailure: boolean;
}

export function resolveHistoryRefreshRetry(
  attempt: number,
  retryDelays: readonly number[],
  hasCachedCandles: boolean,
): HistoryRefreshRetryDecision {
  const retryDelay = Number.isInteger(attempt) && attempt >= 0
    ? retryDelays[attempt]
    : undefined;
  if (Number.isFinite(retryDelay) && Number(retryDelay) >= 0) {
    return { delayMs: Number(retryDelay), terminalFailure: false };
  }
  return { delayMs: null, terminalFailure: !hasCachedCandles };
}
