import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  isApprovedClickId,
  isApprovedSelectId,
  isApprovedValueId,
  isSessionToken,
} from "./allowlist.js";

const powershellScript = fileURLToPath(new URL("../windows/uia-adapter.ps1", import.meta.url));

function requirePositiveInteger(value, name) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new TypeError(String(name) + "_must_be_a_positive_integer");
}

function requireIdentity(identity) {
  const { windowHandle, processId, browserProcessId, windowProcessIds, sessionToken } = identity;
  requirePositiveInteger(windowHandle, "windowHandle");
  requirePositiveInteger(processId, "processId");
  requirePositiveInteger(browserProcessId, "browserProcessId");
  if (!Array.isArray(windowProcessIds) || windowProcessIds.length === 0 || windowProcessIds.length > 100 ||
      windowProcessIds.some((pid) => !Number.isSafeInteger(pid) || pid <= 0) ||
      new Set(windowProcessIds).size !== windowProcessIds.length ||
      !windowProcessIds.includes(browserProcessId) || !windowProcessIds.includes(processId)) {
    throw new TypeError("managed_dev_process_required");
  }
  if (!isSessionToken(sessionToken)) throw new TypeError("managed_dev_session_required");
}

function toWindowsPath(path) {
  if (process.platform === "win32") return path;
  return execFileSync("wslpath", ["-w", path], { encoding: "utf8" }).trim();
}

export class WindowsUiaProvider {
  constructor() {
    this.scriptPath = toWindowsPath(powershellScript);
  }

  #invoke(operation, args = {}, timeoutMs = 10_000) {
    const request = JSON.stringify({ operation, arguments: args });
    let output;
    try {
      output = execFileSync("powershell.exe", [
        "-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", this.scriptPath,
      ], {
        input: request + "\n", encoding: "utf8", timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, windowsHide: true,
      });
    } catch (error) {
      const rawDetail = error?.stderr?.toString?.("utf8")?.trim() || error?.stdout?.toString?.("utf8")?.trim();
      let detail = rawDetail;
      if (rawDetail) {
        try { detail = JSON.parse(rawDetail.split(/\r?\n/).filter(Boolean).at(-1))?.error || rawDetail; } catch {}
      }
      throw new Error(detail || "windows_uia_operation_failed");
    }
    const line = output.trim().split(/\r?\n/).filter(Boolean).at(-1);
    if (!line) throw new Error("windows_uia_empty_response");
    let result;
    try { result = JSON.parse(line); } catch { throw new Error("windows_uia_invalid_response"); }
    if (result?.error) throw new Error(String(result.error));
    return result;
  }

  listMarketXWindows({ sessionToken, browserProcessId, windowProcessIds }) {
    requirePositiveInteger(browserProcessId, "browserProcessId");
    if (!Array.isArray(windowProcessIds) || windowProcessIds.length === 0 || windowProcessIds.length > 100 ||
        windowProcessIds.some((pid) => !Number.isSafeInteger(pid) || pid <= 0) ||
        new Set(windowProcessIds).size !== windowProcessIds.length ||
        !windowProcessIds.includes(browserProcessId)) throw new TypeError("managed_dev_process_required");
    if (!isSessionToken(sessionToken)) throw new TypeError("managed_dev_session_required");
    const result = this.#invoke("list_marketx_windows", { sessionToken, browserProcessId, windowProcessIds });
    if (!Array.isArray(result.windows)) throw new Error("windows_uia_invalid_response");
    return result.windows;
  }

  activateMarketXWindow(identity) {
    requireIdentity(identity);
    return this.#invoke("activate_marketx_window", identity);
  }

  getAccessibilityTree(identity) {
    requireIdentity(identity);
    return this.#invoke("get_accessibility_tree", { ...identity, maxDepth: identity.maxDepth, maxNodes: identity.maxNodes });
  }

  captureMarketXWindow(identity) {
    requireIdentity(identity);
    return this.#invoke("capture_marketx_window", identity, 15_000);
  }

  clickElement({ automationId, role, ...identity }) {
    requireIdentity(identity);
    if (!isApprovedClickId(automationId)) throw new TypeError("action_id_not_approved");
    return this.#invoke("click_element", { ...identity, automationId, role });
  }

  setElementValue({ automationId, value, role, ...identity }) {
    requireIdentity(identity);
    if (!isApprovedValueId(automationId)) throw new TypeError("action_id_not_approved");
    if (typeof value !== "string" || value.length > 4096) throw new TypeError("invalid_value");
    return this.#invoke("set_element_value", { ...identity, automationId, value, role });
  }

  selectElementOption({ automationId, optionName, ...identity }) {
    requireIdentity(identity);
    if (!isApprovedSelectId(automationId)) throw new TypeError("action_id_not_approved");
    if (typeof optionName !== "string" || optionName.length === 0 || optionName.length > 200) throw new TypeError("invalid_option_name");
    return this.#invoke("select_element_option", { ...identity, automationId, optionName });
  }

  waitForElement({ selector, timeoutMs, ...identity }) {
    requireIdentity(identity);
    return this.#invoke("wait_for_element", { ...identity, ...selector, timeoutMs }, Math.min(timeoutMs + 2_000, 35_000));
  }

  pointerAction(args) {
    const identity = {
      windowHandle: args.windowHandle, processId: args.processId,
      browserProcessId: args.browserProcessId, windowProcessIds: args.windowProcessIds,
      sessionToken: args.sessionToken,
    };
    requireIdentity(identity);
    if (args.action === "drag") {
      for (const key of ["x", "y", "endX", "endY"]) {
        if (!Number.isSafeInteger(args[key]) || args[key] < 0 || args[key] > 20_000) throw new TypeError("invalid_pointer_coordinate");
      }
    } else {
      for (const key of ["x", "y"]) {
        if (!Number.isSafeInteger(args[key]) || args[key] < 0 || args[key] > 20_000) throw new TypeError("invalid_pointer_coordinate");
      }
    }
    if (!["move", "click", "double_click", "right_click", "drag", "wheel"].includes(args.action)) throw new TypeError("pointer_action_not_allowed");
    if (args.action === "wheel" && (!Number.isSafeInteger(args.delta) || args.delta === 0 || Math.abs(args.delta) > 1200)) {
      throw new TypeError("invalid_wheel_delta");
    }
    return this.#invoke("pointer_action", args, args.action === "drag" ? 60_000 : 10_000);
  }
}
