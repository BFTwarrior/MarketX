import { isFreshMt5Tick } from "@/services/market-data/mt5Price";
import { normalizeMt5AlertTicks } from "@/services/market-data/mt5AlertTicks";
import { orderedTechnicalPricePoints } from "@/services/dynamicAlertTargets";
import { symbolAliasCandidates } from "@/services/market-data/symbolAliases";
import type { PriceSnapshot } from "./pushAlertEvaluationModel";

const MT5_TICK_REPLAY_LOOKBACK_MS = 60 * 60_000;
const MT5_STREAM_WARMUP_RETRY_MS = 350;

async function waitForWarmup(): Promise<void> {
  await new Promise((resolve) =>
    setTimeout(resolve, MT5_STREAM_WARMUP_RETRY_MS),
  );
}

export async function fetchMt5Price(
  symbol: string,
): Promise<PriceSnapshot | undefined> {
  const configuredBase = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  const apiBase = (configuredBase || "http://localhost:8080").replace(
    /\/+$/,
    "",
  );
  const normalized = symbol.trim().toUpperCase();
  const candidates = symbolAliasCandidates(normalized);

  let lastError: unknown;
  for (const candidate of candidates) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetch(
          `${apiBase}/api/v1/mt5/ticks?symbols=${encodeURIComponent(candidate)}&since=${Date.now() - MT5_TICK_REPLAY_LOOKBACK_MS}`,
          { cache: "no-store" },
        );
        if (!response.ok) {
          throw new Error(
            `MT5 ticks request failed (${response.status} ${response.statusText})`,
          );
        }
        const body = (await response.json()) as {
          connected?: boolean;
          ticks?: Array<{
            symbol?: string;
            bid?: number;
            ask?: number;
            timestamp?: number;
            time_msc?: number;
            received_at?: number;
          }>;
        };
        if (body.connected === false) return undefined;
        const receivedTicks = normalizeMt5AlertTicks(body.ticks ?? [], candidate);
        const receivedLatest = receivedTicks[receivedTicks.length - 1];
        if (receivedLatest && isFreshMt5Tick(receivedLatest.receivedAt)) {
          const ticks = orderedTechnicalPricePoints(undefined, receivedTicks);
          const latest = ticks[ticks.length - 1];
          if (latest) {
            return {
              current: latest.price,
              ticks,
              receivedThrough: receivedLatest.receivedAt,
            };
          }
        }
      } catch (error) {
        lastError = error;
        if (attempt === 0) {
          // A cold bridge can briefly fail while its symbol subscription starts.
          await waitForWarmup();
          continue;
        }
        break;
      }
      if (attempt === 0) {
        // The bridge also selects catalog-only symbols on the first request.
        await waitForWarmup();
      }
    }
  }
  if (lastError) throw lastError;
  return undefined;
}

export async function fetchCurrentPrice(
  symbol: string,
): Promise<PriceSnapshot | undefined> {
  // The runtime catalog and chart are MT5-backed.
  return fetchMt5Price(symbol);
}
