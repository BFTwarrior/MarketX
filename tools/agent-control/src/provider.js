import { WindowsUiaProvider } from "./windows-uia-provider.js";
import {
  APP_WINDOW_TITLE,
  MOCK_SESSION_TOKEN,
  isApprovedClickId,
  isApprovedSelectId,
  isApprovedValueId,
  isSessionToken,
} from "./allowlist.js";

const mockPng =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Jf8AAAAASUVORK5CYII=";

function makeMockTree() {
  return {
    role: "window", name: APP_WINDOW_TITLE, automationId: "app-root",
    isEnabled: true, isOffscreen: false,
    bounds: { x: 100, y: 100, width: 1440, height: 900 },
    children: [
      { role: "button", name: "Symbol search", automationId: "marketx.agent.symbol-search-button", isEnabled: true, isOffscreen: false, bounds: { x: 110, y: 110, width: 40, height: 40 }, children: [] },
      { role: "edit", name: "Symbol", automationId: "marketx.agent.symbol-search-input", isEnabled: true, isOffscreen: false, bounds: { x: 160, y: 110, width: 160, height: 32 }, value: "BTCUSDT", children: [] },
      { role: "button", name: "Profile", automationId: "marketx.agent.profile-menu-button", isEnabled: true, isOffscreen: false, bounds: { x: 1260, y: 110, width: 40, height: 40 }, children: [] },
      { role: "menuitemcheckbox", name: "Toggle theme", automationId: "marketx.agent.theme-toggle", isEnabled: true, isOffscreen: false, bounds: { x: 1120, y: 170, width: 160, height: 32 }, isChecked: false, children: [] },
    ],
  };
}

function walk(node, visit) {
  visit(node);
  for (const child of node.children ?? []) walk(child, visit);
}

function findAll(root, selector) {
  const matches = [];
  walk(root, (node) => {
    if (selector.automationId && node.automationId !== selector.automationId) return;
    if (selector.name && node.name !== selector.name) return;
    if (selector.role && node.role !== selector.role) return;
    matches.push(node);
  });
  return matches;
}

function requireUnique(root, selector) {
  const matches = findAll(root, selector);
  if (matches.length !== 1) throw new Error(matches.length === 0 ? "element_not_found" : "element_ambiguous");
  return matches[0];
}

function assertApprovedActionId(automationId, allowed) {
  if (!allowed(automationId)) throw new Error("action_id_not_approved");
}

function requireProcessSet(browserProcessId, windowProcessIds) {
  if (!Number.isSafeInteger(browserProcessId) || browserProcessId <= 0 ||
      !Array.isArray(windowProcessIds) || windowProcessIds.length === 0 ||
      !windowProcessIds.includes(browserProcessId) ||
      windowProcessIds.some((pid) => !Number.isSafeInteger(pid) || pid <= 0)) {
    throw new Error("managed_dev_process_required");
  }
}

export class MockAutomationProvider {
  constructor({ windows, sessionToken = MOCK_SESSION_TOKEN, browserProcessId = 42420, windowProcessIds = [browserProcessId] } = {}) {
    if (!isSessionToken(sessionToken)) throw new TypeError("invalid_session_token");
    this.sessionToken = sessionToken;
    this.window = {
      found: true, windowHandle: 4242, name: APP_WINDOW_TITLE, processId: 42420,
      bounds: { x: 100, y: 100, width: 1440, height: 900 },
      clientBounds: { x: 0, y: 0, width: 1440, height: 860 },
    };
    this.browserProcessId = browserProcessId;
    this.windowProcessIds = windowProcessIds;
    this.windows = windows ?? [this.window];
    this.tree = makeMockTree();
    this.pointerLog = [];
  }

  listMarketXWindows({ sessionToken, browserProcessId, windowProcessIds }) {
    if (sessionToken !== this.sessionToken) return [];
    requireProcessSet(browserProcessId, windowProcessIds);
    if (browserProcessId !== this.browserProcessId ||
        JSON.stringify(windowProcessIds) !== JSON.stringify(this.windowProcessIds)) return [];
    return structuredClone(this.windows.filter((window) =>
      window.name === APP_WINDOW_TITLE &&
      windowProcessIds.includes(window.processId),
    ));
  }

  activateMarketXWindow({ windowHandle, processId, browserProcessId, windowProcessIds, sessionToken }) {
    this.#assertWindow(windowHandle, processId, browserProcessId, windowProcessIds, sessionToken);
    return { activated: true, isForeground: true };
  }

  getAccessibilityTree({ windowHandle, processId, browserProcessId, windowProcessIds, sessionToken, maxDepth = 5, maxNodes = 250 }) {
    this.#assertWindow(windowHandle, processId, browserProcessId, windowProcessIds, sessionToken);
    let remaining = maxNodes;
    const project = (node, depth) => {
      if (remaining <= 0) return null;
      remaining -= 1;
      const result = {
        role: node.role, name: node.name, automationId: node.automationId,
        isEnabled: node.isEnabled, isOffscreen: node.isOffscreen, bounds: structuredClone(node.bounds),
      };
      if (node.selected !== undefined) result.selected = node.selected;
      if (node.isChecked !== undefined) result.isChecked = node.isChecked;
      result.children = depth >= maxDepth ? [] : (node.children ?? []).map((child) => project(child, depth + 1)).filter(Boolean);
      return result;
    };
    return project(this.tree, 0);
  }

  captureMarketXWindow({ windowHandle, processId, browserProcessId, windowProcessIds, sessionToken }) {
    this.#assertWindow(windowHandle, processId, browserProcessId, windowProcessIds, sessionToken);
    return { mimeType: "image/png", data: mockPng, name: APP_WINDOW_TITLE };
  }

  clickElement({ windowHandle, processId, browserProcessId, windowProcessIds, sessionToken, automationId, role }) {
    this.#assertWindow(windowHandle, processId, browserProcessId, windowProcessIds, sessionToken);
    assertApprovedActionId(automationId, isApprovedClickId);
    const el = requireUnique(this.tree, { automationId, role });
    if (!el.isEnabled) throw new Error("element_disabled");
    if (el.role === "menuitemcheckbox") el.isChecked = !el.isChecked;
    return { clicked: true, role: el.role, name: el.name, automationId: el.automationId };
  }

  setElementValue({ windowHandle, processId, browserProcessId, windowProcessIds, sessionToken, automationId, role, value }) {
    this.#assertWindow(windowHandle, processId, browserProcessId, windowProcessIds, sessionToken);
    assertApprovedActionId(automationId, isApprovedValueId);
    const el = requireUnique(this.tree, { automationId, role });
    if (el.role !== "edit") throw new Error("value_pattern_unavailable");
    if (value.length > 4096) throw new Error("value_too_long");
    el.value = value;
    return { set: true, automationId: el.automationId };
  }

  selectElementOption({ windowHandle, processId, browserProcessId, windowProcessIds, sessionToken, automationId, optionName }) {
    this.#assertWindow(windowHandle, processId, browserProcessId, windowProcessIds, sessionToken);
    assertApprovedActionId(automationId, isApprovedSelectId);
    const el = requireUnique(this.tree, { automationId });
    if (el.role !== "combobox") throw new Error("selection_pattern_unavailable");
    if (!el.options.includes(optionName)) throw new Error("option_not_found");
    el.selected = optionName;
    return { selected: optionName, automationId: el.automationId };
  }

  waitForElement({ windowHandle, processId, browserProcessId, windowProcessIds, sessionToken, selector }) {
    this.#assertWindow(windowHandle, processId, browserProcessId, windowProcessIds, sessionToken);
    const matches = findAll(this.tree, selector);
    if (matches.length > 1) throw new Error("element_ambiguous");
    if (matches.length === 0) return { found: false };
    const el = matches[0];
    return { found: true, role: el.role, name: el.name, automationId: el.automationId };
  }

  pointerAction({ windowHandle, processId, browserProcessId, windowProcessIds, sessionToken, action, x, y, endX, endY, delta }) {
    this.#assertWindow(windowHandle, processId, browserProcessId, windowProcessIds, sessionToken);
    if (!["move", "click", "double_click", "right_click", "drag", "wheel"].includes(action)) throw new Error("pointer_action_not_allowed");
    const { width, height } = this.window.clientBounds;
    const points = action === "drag" ? [[x, y], [endX, endY]] : [[x, y]];
    if (points.some(([px, py]) => !Number.isSafeInteger(px) || !Number.isSafeInteger(py) || px < 0 || py < 0 || px >= width || py >= height)) throw new Error("pointer_outside_marketx_client_area");
    if (action === "wheel" && (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 1200)) throw new Error("invalid_wheel_delta");
    this.pointerLog.push({ action, x, y, endX, endY, delta });
    return { performed: true, scope: "marketx_client_area", action };
  }

  #assertWindow(windowHandle, processId, browserProcessId, windowProcessIds, sessionToken) {
    if (!isSessionToken(sessionToken) || sessionToken !== this.sessionToken) throw new Error("managed_dev_session_required");
    const windows = this.listMarketXWindows({ sessionToken, browserProcessId, windowProcessIds });
    if (windows.length !== 1 || windows[0].windowHandle !== windowHandle || windows[0].processId !== processId) {
      throw new Error("managed_dev_window_required");
    }
  }
}

export function createAutomationProvider(env = process.env) {
  if (env.AGENT_CONTROL_PROVIDER === "mock" || env.NODE_ENV === "test") return new MockAutomationProvider();
  return new WindowsUiaProvider();
}
