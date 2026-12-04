import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { test } from "node:test";

import {
  BrowserAlertTriggerQueue,
  type BrowserAlertTriggerCandidate,
} from "../../src/services/notifications/browserAlertTriggerQueue";

/**
 * RACE-004 regression coverage, layer 1: the queue class itself.
 *
 * A long-lived trigger queue must keep a pending crossing and deduplicate a
 * re-evaluated crossing, because that is exactly what the alert engine relies on
 * once the queue outlives effect restarts.
 *
 * Layer 2 - "the alert engine must not dispose that queue when its effect
 * restarts" - used to live here as a source assertion, because this repository had
 * no jsdom and React effect teardown could not be executed in Node. jsdom and
 * Testing Library are now available, so that assertion was replaced by a real
 * behavioural test in `alertEngineTriggerQueue.dom.test.ts`, which renders the hook
 * and counts actual dispose() calls.
 *
 * The source assertions were deleted rather than kept alongside: they could only
 * prove the absence of a call shape, and the behavioural test proves the behaviour
 * itself.
 */

const candidate: BrowserAlertTriggerCandidate = {
  alertId: "trendline-1",
  revision: "crossDown:BTCUSD:7:dynamic-line",
  triggerPrice: 63_965.72,
  targetPrice: 63_966.305,
};

test("a long-lived queue keeps a pending crossing and deduplicates re-evaluation", async () => {
  const scheduled: Array<{ callback: () => void; delay: number }> = [];
  let attempts = 0;
  let notifications = 0;
  const queue = new BrowserAlertTriggerQueue<string>({
    isCurrent: () => true,
    attempt: async () => {
      attempts += 1;
      return attempts === 1
        ? { status: "retryable" }
        : { status: "committed", value: "fired" };
    },
    notify: () => {
      notifications += 1;
    },
    schedule: (callback, delay) => {
      scheduled.push({ callback, delay });
      return {} as ReturnType<typeof setTimeout>;
    },
    cancel: () => undefined,
  });

  queue.enqueue(candidate);
  await setImmediate();
  assert.equal(attempts, 1);
  assert.equal(queue.pendingCount(), 1);
  assert.equal(notifications, 0);

  // The engine effect restarted and re-evaluated the same crossing. A long-lived
  // queue must treat this as the same pending attempt, not a second one.
  queue.enqueue(candidate);
  await setImmediate();
  assert.equal(attempts, 1, "the re-evaluated crossing must not start a second attempt");
  assert.equal(queue.pendingCount(), 1);

  scheduled.shift()?.callback();
  await setImmediate();
  assert.equal(notifications, 1, "the crossing must notify exactly once");
  assert.equal(queue.pendingCount(), 0);
  queue.dispose();
});

