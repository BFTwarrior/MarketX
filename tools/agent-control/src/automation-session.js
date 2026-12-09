import { APP_WINDOW_TITLE, isSessionToken } from "./allowlist.js";

const DEFAULT_WINDOW_WAIT_MS = 30_000;
const WINDOW_POLL_INTERVAL_MS = 200;

function publicWindow(window) {
  return {
    found: true,
    windowHandle: window.windowHandle,
    processId: window.processId,
    name: APP_WINDOW_TITLE,
    bounds: window.bounds,
    clientBounds: window.clientBounds,
  };
}

function validProcessSet(processId, windowProcessIds) {
  return Number.isSafeInteger(processId) && processId > 0 &&
    Array.isArray(windowProcessIds) &&
    windowProcessIds.length > 0 &&
    windowProcessIds.every((id) => Number.isSafeInteger(id) && id > 0) &&
    windowProcessIds.includes(processId);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class AutomationSession {
  constructor(provider, launcher, { windowWaitMs = DEFAULT_WINDOW_WAIT_MS } = {}) {
    this.provider = provider;
    this.launcher = launcher;
    this.windowWaitMs = windowWaitMs;
    this.authorization = null;
  }

  async getMarketXWindow() {
    const window = await this.#currentAuthorizedWindow();
    return window ? publicWindow(window) : { found: false, name: APP_WINDOW_TITLE };
  }

  async startMarketXDev() {
    const current = await this.#currentAuthorizedWindow();
    if (current) return { started: false, running: true, window: publicWindow(current) };
    const launch = await this.launcher.start();
    if (!launch?.running || !isSessionToken(launch.sessionToken) ||
        !validProcessSet(launch.processId, launch.windowProcessIds)) {
      if (launch?.running) await this.launcher.stop();
      throw new Error("managed_dev_launch_identity_missing");
    }
    try {
      const deadline = Date.now() + this.windowWaitMs;
      while (Date.now() <= deadline) {
        const status = await this.launcher.status();
        if (!status.running || status.sessionToken !== launch.sessionToken ||
            status.processId !== launch.processId ||
            !validProcessSet(status.processId, status.windowProcessIds)) {
          throw new Error("managed_dev_process_exited");
        }
        const windows = await this.provider.listMarketXWindows({
          sessionToken: launch.sessionToken,
          browserProcessId: launch.processId,
          windowProcessIds: status.windowProcessIds,
        });
        const matches = windows.filter((window) =>
          window.name === APP_WINDOW_TITLE &&
          status.windowProcessIds.includes(window.processId) &&
          Number.isSafeInteger(window.windowHandle) && window.windowHandle > 0,
        );
        if (matches.length > 1) throw new Error("managed_dev_window_ambiguous");
        if (matches.length === 1) {
          const window = matches[0];
          this.authorization = {
            sessionToken: launch.sessionToken,
            browserProcessId: launch.processId,
            windowProcessIds: [...status.windowProcessIds],
            windowHandle: window.windowHandle,
            processId: window.processId,
          };
          await this.provider.activateMarketXWindow({ ...this.authorization });
          const activatedWindow = await this.#currentAuthorizedWindow();
          if (!activatedWindow) throw new Error("managed_dev_window_lost_after_activate");
          return { started: Boolean(launch.started), running: true, window: publicWindow(activatedWindow) };
        }
        await wait(WINDOW_POLL_INTERVAL_MS);
      }
      throw new Error("managed_dev_window_not_found");
    } catch (error) {
      await this.launcher.stop();
      throw error;
    }
  }

  async stopMarketXDev() {
    try {
      return await this.launcher.stop();
    } finally {
      this.authorization = null;
    }
  }

  async getAccessibilityTree(args) {
    const identity = await this.#requireAuthorizedWindow(args);
    const tree = await this.provider.getAccessibilityTree({ ...args, ...identity });
    if (tree?.role === "window") tree.name = APP_WINDOW_TITLE;
    return tree;
  }

  async captureMarketXWindow(args) {
    const identity = await this.#requireAuthorizedWindow(args);
    return { ...await this.provider.captureMarketXWindow(identity), name: APP_WINDOW_TITLE };
  }

  async clickElement(args) {
    return this.provider.clickElement({ ...args, ...await this.#requireAuthorizedWindow(args) });
  }

  async setElementValue(args) {
    return this.provider.setElementValue({ ...args, ...await this.#requireAuthorizedWindow(args) });
  }

  async selectElementOption(args) {
    return this.provider.selectElementOption({ ...args, ...await this.#requireAuthorizedWindow(args) });
  }

  async waitForElement(args) {
    return this.provider.waitForElement({ ...args, ...await this.#requireAuthorizedWindow(args) });
  }

  async pointerAction(args) {
    return this.provider.pointerAction({
      ...args, ...await this.#requireAuthorizedWindow(args),
    });
  }

  async #currentAuthorizedWindow() {
    if (!this.authorization) return null;
    const identity = this.authorization;
    const status = await this.launcher.status();
    if (!status.running || status.sessionToken !== identity.sessionToken ||
        status.processId !== identity.browserProcessId ||
        !validProcessSet(status.processId, status.windowProcessIds) ||
        !status.windowProcessIds.includes(identity.processId)) {
      this.authorization = null;
      return null;
    }
    identity.windowProcessIds = [...status.windowProcessIds];
    const windows = await this.provider.listMarketXWindows({
      sessionToken: identity.sessionToken,
      browserProcessId: identity.browserProcessId,
      windowProcessIds: identity.windowProcessIds,
    });
    const matches = windows.filter((window) =>
      window.name === APP_WINDOW_TITLE &&
      window.windowHandle === identity.windowHandle &&
      window.processId === identity.processId,
    );
    if (matches.length !== 1) {
      this.authorization = null;
      return null;
    }
    return matches[0];
  }

  async #requireAuthorizedWindow({ windowHandle, processId }) {
    const current = await this.#currentAuthorizedWindow();
    if (!current || current.windowHandle !== windowHandle || current.processId !== processId) {
      throw new Error("managed_dev_window_required");
    }
    return { ...this.authorization };
  }
}
