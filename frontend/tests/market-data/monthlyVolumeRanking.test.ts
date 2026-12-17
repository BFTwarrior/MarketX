import { equal, deepStrictEqual } from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { test } from "node:test";
import { getDefaultStore } from "jotai";
import {
  hasCurrentMonthlyVolumeRank,
  monthlyVolumeRankingsAtom,
  startPublicSpotMonthlyVolumeRanking,
} from "../../src/services/market-data/monthlyVolumeRanking";
import { marketSymbolFromPublicSpot } from "../../src/services/market-data/symbols";

test("only the current ranking algorithm can reuse stored turnover", () => {
  equal(hasCurrentMonthlyVolumeRank(undefined), false);
  for (const version of [undefined, 0, 1, 2, 3, 4]) {
    const cached = { algorithmVersion: version, turnoverUsd: 45 };
    equal(hasCurrentMonthlyVolumeRank(cached), version === 3);
  }
});

test("Reality-only catalogs clear stale rankings without requesting underlying turnover", async (t) => {
  const request = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  const store = getDefaultStore();
  const instrument = marketSymbolFromPublicSpot("bitget", "RXYZUSDT", "RXYZ", "USDT", 0.01, true);
  const original = store.get(monthlyVolumeRankingsAtom);
  store.set(monthlyVolumeRankingsAtom, { [instrument.id]: 123 });
  const stop = startPublicSpotMonthlyVolumeRanking([instrument]);
  try {
    await setImmediate();
    deepStrictEqual(store.get(monthlyVolumeRankingsAtom), {});
    equal(request.mock.callCount(), 0);
  } finally {
    stop();
    store.set(monthlyVolumeRankingsAtom, original);
  }
});
