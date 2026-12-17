import { atom, getDefaultStore } from "jotai";
import { subscriptionKey, type Timeframe } from "@/types";

export interface FeedObservation {
  symbol: string;
  timeframe?: Timeframe;
  state: "ok" | "failed" | "removed";
}

interface Health {
  failed: boolean;
  lastSuccess?: number;
}

export const feedHealthAtom = atom<Record<string, Health>>({});

export function recordFeedHealth(observations: readonly FeedObservation[]) {
  if (!observations.length) return;
  getDefaultStore().set(feedHealthAtom, previous => {
    const next = { ...previous };
    const now = Date.now();
    for (const observation of observations) {
      const key = subscriptionKey(observation.symbol, observation.timeframe);
      if (observation.state === "removed") delete next[key];
      else if (observation.state === "ok") next[key] = { failed: false, lastSuccess: now };
      else next[key] = { failed: true, lastSuccess: next[key]?.lastSuccess };
    }
    return next;
  });
}
