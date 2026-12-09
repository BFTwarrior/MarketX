import "../shims/pathAliases";
import assert from "node:assert/strict";
import test from "node:test";
import { createStore } from "jotai";
import {
  executionAccountsAtom,
  selectedExecutionAccountIdAtom,
} from "../../src/store/executionRegistryStore";
import { executionModeAtom, mt5EnabledAtom } from "../../src/store/mt5Store";
import { replaySelectionModeAtom, replayToolbarOpenAtom } from "../../src/store/replayUiState";
import { chooseTradeEntryAtom } from "../../src/store/tradeEntryStore";
import { desktopWorkspaceAtom } from "../../src/store/uiStore";

function connectedDemoStore() {
  const store = createStore();
  store.set(executionAccountsAtom, [{
    id: "demo",
    label: "Test broker",
    venueKind: "metatrader5",
    brokerCode: "test-broker",
    externalAccountRef: "123",
    mode: "demo",
    status: "ready",
    currency: "USD",
    tradeAllowed: true,
  }]);
  store.set(selectedExecutionAccountIdAtom, "demo");
  assert.equal(store.get(mt5EnabledAtom), true);
  store.set(executionModeAtom, "mt5");
  return store;
}

test("the simulator entry switches to simulated execution before showing the trade workspace", () => {
  const store = connectedDemoStore();
  const observedModes: string[] = [];
  const unsubscribe = store.sub(desktopWorkspaceAtom, () => {
    observedModes.push(store.get(executionModeAtom));
  });

  store.set(chooseTradeEntryAtom, "simulator");

  unsubscribe();
  assert.equal(store.get(desktopWorkspaceAtom), "trade");
  assert.deepEqual(observedModes, ["simulator"]);
});

test("the replay entry opens controls without selecting a bar, changing workspace, or switching mode", () => {
  const store = connectedDemoStore();

  store.set(chooseTradeEntryAtom, "replay");

  assert.equal(store.get(replayToolbarOpenAtom), true);
  assert.equal(store.get(replaySelectionModeAtom), "idle");
  assert.equal(store.get(desktopWorkspaceAtom), "chart");
  assert.equal(store.get(executionModeAtom), "mt5");
});

test("the MT5 workbench entry preserves the current execution mode in both account states", () => {
  for (const store of [createStore(), connectedDemoStore()]) {
    const initialMode = store.get(executionModeAtom);

    store.set(chooseTradeEntryAtom, "workbench");

    assert.equal(store.get(desktopWorkspaceAtom), "trade");
    assert.equal(store.get(executionModeAtom), initialMode);
  }
});
