import test from "node:test";
import assert from "node:assert/strict";
import { AutomationSession } from "../src/automation-session.js";
import { APP_WINDOW_TITLE, MOCK_SESSION_TOKEN } from "../src/allowlist.js";
import { MockAutomationProvider } from "../src/provider.js";
import { MockDevLauncher } from "../src/dev-launcher.js";

test("session authorizes only the unique title and PID in the launched Edge profile", async () => {
  const devWindow = {
    found: true, windowHandle: 4242, processId: 42420, name: APP_WINDOW_TITLE,
    bounds: { x: 100, y: 100, width: 1440, height: 900 },
  };
  const unrelatedWindow = {
    found: true, windowHandle: 8111, processId: 81110, name: APP_WINDOW_TITLE,
    bounds: { x: 0, y: 0, width: 800, height: 600 },
  };
  const provider = new MockAutomationProvider({ windows: [devWindow, unrelatedWindow] });
  const launcher = new MockDevLauncher();
  const session = new AutomationSession(provider, launcher);

  const started = await session.startMarketXDev();
  assert.equal(started.window.windowHandle, 4242);
  assert.equal(started.window.processId, 42420);
  assert.equal(started.window.name, APP_WINDOW_TITLE);
  assert.equal(JSON.stringify(started).includes(MOCK_SESSION_TOKEN), false);

  await assert.rejects(
    () => session.clickElement({
      windowHandle: unrelatedWindow.windowHandle, processId: unrelatedWindow.processId,
      automationId: "marketx.agent.symbol-search-button",
    }),
    /managed_dev_window_required/,
  );
  await assert.rejects(
    () => session.clickElement({
      windowHandle: devWindow.windowHandle, processId: unrelatedWindow.processId,
      automationId: "marketx.agent.symbol-search-button",
    }),
    /managed_dev_window_required/,
  );
  assert.equal((await session.getMarketXWindow()).windowHandle, 4242);

  const tree = await session.getAccessibilityTree({ windowHandle: 4242, processId: 42420, maxDepth: 5, maxNodes: 250 });
  assert.equal(JSON.stringify(tree).includes(MOCK_SESSION_TOKEN), false);

  launcher.running = false;
  assert.equal((await session.getMarketXWindow()).found, false);
  await assert.rejects(
    () => session.clickElement({
      windowHandle: devWindow.windowHandle, processId: devWindow.processId,
      automationId: "marketx.agent.symbol-search-button",
    }),
    /managed_dev_window_required/,
  );
  launcher.running = true;

  await session.stopMarketXDev();
  assert.equal((await session.getMarketXWindow()).found, false);
});

test("session supports a renderer PID only when it belongs to the launched Edge profile", async () => {
  const window = {
    found: true, windowHandle: 4343, processId: 42421, name: APP_WINDOW_TITLE,
    bounds: { x: 100, y: 100, width: 1440, height: 900 },
  };
  const provider = new MockAutomationProvider({
    windows: [window],
    browserProcessId: 42420,
    windowProcessIds: [42420, 42421],
  });
  const launcher = {
    running: false,
    start() {
      this.running = true;
      return {
        started: true, running: true, sessionToken: MOCK_SESSION_TOKEN,
        processId: 42420, windowProcessIds: [42420, 42421],
      };
    },
    status() {
      return {
        running: this.running, sessionToken: this.running ? MOCK_SESSION_TOKEN : null,
        processId: this.running ? 42420 : null,
        windowProcessIds: this.running ? [42420, 42421] : [],
      };
    },
    stop() {
      this.running = false;
      return { stopped: true, running: false };
    },
  };
  const session = new AutomationSession(provider, launcher, { windowWaitMs: 0 });
  const result = await session.startMarketXDev();
  assert.equal(result.window.processId, 42421);
  assert.equal(result.window.windowHandle, 4343);
  const clicked = await session.clickElement({
    windowHandle: 4343, processId: 42421, automationId: "marketx.agent.profile-menu-button",
  });
  assert.equal(clicked.clicked, true);
});

test("session fails closed when the profile process set has no unique Market X window", async () => {
  const provider = new MockAutomationProvider();
  const launcher = {
    stopped: false,
    start() {
      return { started: true, running: true, sessionToken: "fedcba9876543210fedcba9876543210", processId: 42420, windowProcessIds: [42420] };
    },
    status() {
      return { running: true, sessionToken: "fedcba9876543210fedcba9876543210", processId: 42420, windowProcessIds: [42420] };
    },
    stop() {
      this.stopped = true;
      return { stopped: true, running: false };
    },
  };
  const session = new AutomationSession(provider, launcher, { windowWaitMs: 0 });

  await assert.rejects(() => session.startMarketXDev(), /managed_dev_window_not_found/);
  assert.equal(launcher.stopped, true);
  assert.equal((await session.getMarketXWindow()).found, false);
});
