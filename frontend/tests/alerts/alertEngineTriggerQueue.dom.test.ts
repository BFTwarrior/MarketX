// Must be the first import: ES imports evaluate in order, and React must not be
// loaded before `document` exists.
import "../support/installDom.js";

import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { act, createElement } from "react";
import { render } from "@testing-library/react";
import { getDefaultStore } from "jotai";

import { useAlertEngine } from "../../src/hooks/useAlertEngine.js";
import { BrowserAlertTriggerQueue } from "../../src/services/notifications/browserAlertTriggerQueue.js";
import { workspaceReadyAtom } from "../../src/store/authStore.js";
import { marketSymbolsAtom } from "../../src/store/marketSymbolStore.js";

/**
 * Behavioural coverage for RACE-004, replacing a source assertion that could only
 * prove "this file does not contain that call".
 *
 * The defect: the trigger queue was constructed inside the evaluation effect and
 * disposed in that effect's cleanup. The effect restarts whenever the market
 * catalog changes, so each restart discarded the pending crossings the queue
 * exists to preserve - and the queue is only opened during an API outage.
 *
 * The test drives the real hook in jsdom and counts real dispose() calls, so it
 * observes behaviour rather than source text. It also asserts the effect actually
 * restarted: without that check a run where the effect never re-ran would pass for
 * the wrong reason.
 */

test("a restarted alert engine keeps its trigger queue and disposes it on unmount", async () => {
  const store = getDefaultStore();

  const dispose = mock.method(BrowserAlertTriggerQueue.prototype, "dispose");
  const subscribe = mock.method(store, "sub");

  try {
    store.set(workspaceReadyAtom, true);

    function Probe() {
      useAlertEngine();
      return null;
    }

    const view = render(createElement(Probe));

    const subscriptionsAtMount = subscribe.mock.callCount();
    assert.ok(
      subscriptionsAtMount > 0,
      "with a ready workspace the evaluation effect must subscribe, otherwise this test proves nothing",
    );
    assert.equal(dispose.mock.callCount(), 0, "mounting must not dispose the queue");

    // A catalog change restarts the evaluation effect. Before the fix this was the
    // exact moment the pending crossings were thrown away.
    await act(async () => {
      store.set(marketSymbolsAtom, (previous) => previous.slice());
    });

    assert.ok(
      subscribe.mock.callCount() > subscriptionsAtMount,
      "the effect must really have restarted - otherwise the dispose assertion below is vacuous",
    );
    assert.equal(
      dispose.mock.callCount(),
      0,
      "an effect restart must not dispose the trigger queue - that is the RACE-004 defect",
    );

    view.unmount();

    assert.equal(
      dispose.mock.callCount(),
      1,
      "unmounting must dispose the queue exactly once, otherwise its retry timers leak",
    );
  } finally {
    dispose.mock.restore();
    subscribe.mock.restore();
  }
});