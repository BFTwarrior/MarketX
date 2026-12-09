import test from "node:test";
import assert from "node:assert/strict";
import { APPROVED_ACTION_IDS, MOCK_SESSION_TOKEN } from "../src/allowlist.js";
import { MockAutomationProvider } from "../src/provider.js";

function identity(provider) {
  const window = provider.window;
  return {
    sessionToken: MOCK_SESSION_TOKEN,
    browserProcessId: provider.browserProcessId,
    windowProcessIds: provider.windowProcessIds,
    windowHandle: window.windowHandle,
    processId: window.processId,
  };
}

test("mock exposes a bounded tree without control values or private session state", () => {
  const provider = new MockAutomationProvider();
  const auth = identity(provider);
  const tree = provider.getAccessibilityTree({ ...auth, maxDepth: 5, maxNodes: 250 });
  assert.equal(tree.name, "Market X");
  assert.equal(JSON.stringify(tree).includes("BTCUSDT"), false);
  assert.equal(JSON.stringify(tree).includes('"value"'), false);
  assert.equal(JSON.stringify(tree).includes(MOCK_SESSION_TOKEN), false);
});

test("exact approved IDs separate click, value, and unavailable select actions", () => {
  const provider = new MockAutomationProvider();
  const auth = identity(provider);
  assert.deepEqual(APPROVED_ACTION_IDS, [
    "marketx.agent.symbol-search-button",
    "marketx.agent.symbol-search-input",
    "marketx.agent.profile-menu-button",
    "marketx.agent.theme-toggle",
  ]);

  for (const automationId of ["marketx.agent.unknown-button", "marketx.agent.theme-select"]) {
    assert.throws(() => provider.clickElement({ ...auth, automationId }), /action_id_not_approved/);
  }
  for (const automationId of ["marketx.agent.symbol-search-button", "marketx.agent.profile-menu-button", "marketx.agent.theme-toggle"]) {
    assert.equal(provider.clickElement({ ...auth, automationId }).clicked, true);
  }
  assert.equal(provider.clickElement({ ...auth, automationId: "marketx.agent.theme-toggle", role: "menuitemcheckbox" }).clicked, true);
  assert.equal(provider.setElementValue({
    ...auth, automationId: "marketx.agent.symbol-search-input", value: "ETHUSDT",
  }).set, true);
  assert.throws(() => provider.setElementValue({
    ...auth, automationId: "marketx.agent.theme-toggle", value: "Light",
  }), /action_id_not_approved/);
  assert.throws(() => provider.selectElementOption({
    ...auth, automationId: "marketx.agent.theme-toggle", optionName: "Light",
  }), /action_id_not_approved/);
  assert.throws(() => provider.clickElement({
    ...auth, sessionToken: "ffffffffffffffffffffffffffffffff",
    automationId: "marketx.agent.profile-menu-button",
  }), /managed_dev_session_required/);
});

test("pointer input supports mouse actions only within the Market X client area", () => {
  const provider = new MockAutomationProvider();
  const auth = identity(provider);
  for (const action of ["move", "click", "double_click", "right_click", "drag", "wheel"]) {
    const args = { ...auth, action, x: 120, y: 180 };
    if (action === "drag") Object.assign(args, { endX: 220, endY: 280 });
    if (action === "wheel") args.delta = -120;
    const result = provider.pointerAction(args);
    assert.equal(result.scope, "marketx_client_area");
    assert.equal(result.action, action);
  }
  assert.equal(provider.pointerAction({ ...auth, action: "click", x: 1439, y: 859 }).performed, true);
  assert.throws(() => provider.pointerAction({ ...auth, action: "click", x: 1440, y: 10 }), /pointer_outside_marketx_client_area/);
  assert.throws(() => provider.pointerAction({ ...auth, action: "drag", x: 20, y: 20, endX: 1440, endY: 20 }), /pointer_outside_marketx_client_area/);
  assert.equal(provider.pointerAction({ ...auth, action: "wheel", x: 20, y: 20, delta: 1200 }).action, "wheel");
  assert.equal(provider.pointerAction({ ...auth, action: "wheel", x: 20, y: 20, delta: -1200 }).action, "wheel");
  assert.throws(() => provider.pointerAction({ ...auth, action: "wheel", x: 20, y: 20, delta: 1201 }), /invalid_wheel_delta/);
  assert.throws(() => provider.pointerAction({ ...auth, action: "move", x: 20_001, y: 20 }), /pointer_outside_marketx_client_area/);
  assert.throws(() => provider.pointerAction({ ...auth, action: "middle_click", x: 20, y: 20 }), /pointer_action_not_allowed/);
});
