import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  APP_WINDOW_TITLE,
  MOCK_SESSION_TOKEN,
  isSessionToken,
} from "./allowlist.js";

const fixedLauncher = fileURLToPath(new URL("../scripts/marketx-dev.sh", import.meta.url));
const fixedEdgeLauncher = fileURLToPath(new URL("../windows/edge-launcher.ps1", import.meta.url));

function positiveProcessId(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function validProcessSet(browserProcessId, windowProcessIds) {
  return positiveProcessId(browserProcessId) &&
    Array.isArray(windowProcessIds) && windowProcessIds.length > 0 && windowProcessIds.length <= 100 &&
    windowProcessIds.every(positiveProcessId) &&
    new Set(windowProcessIds).size === windowProcessIds.length &&
    windowProcessIds.includes(browserProcessId);
}

function parseJsonLine(output, emptyError, invalidError) {
  const line = output.trim().split(/\r?\n/).filter(Boolean).at(-1);
  if (!line) throw new Error(emptyError);
  try { return JSON.parse(line); } catch { throw new Error(invalidError); }
}

function windowsPath(path) {
  if (process.platform === "win32") return path;
  return execFileSync("wslpath", ["-w", path], { encoding: "utf8" }).trim();
}

export class MockDevLauncher {
  constructor() {
    this.running = false;
  }

  start() {
    const alreadyRunning = this.running;
    this.running = true;
    return { started: !alreadyRunning, running: true, sessionToken: MOCK_SESSION_TOKEN, processId: 42420, windowProcessIds: [42420] };
  }

  stop() {
    const wasRunning = this.running;
    this.running = false;
    return { stopped: wasRunning, running: false };
  }

  status() {
    return {
      running: this.running,
      sessionToken: this.running ? MOCK_SESSION_TOKEN : null,
      processId: this.running ? 42420 : null,
      windowProcessIds: this.running ? [42420] : [],
    };
  }
}

export class FixedDevLauncher {
  constructor() {
    this.edgeLauncherPath = windowsPath(fixedEdgeLauncher);
  }

  #runBash(action) {
    if (!["start", "stop", "status"].includes(action)) throw new Error("launcher_action_not_allowed");
    if (process.platform !== "linux") throw new Error("launcher_requires_wsl");
    const output = execFileSync("bash", [fixedLauncher, action], {
      encoding: "utf8", timeout: 15_000, maxBuffer: 64 * 1024, windowsHide: true,
    });
    return parseJsonLine(output, "launcher_empty_response", "launcher_invalid_response");
  }

  #runEdge(operation, token) {
    if (!["start_marketx_edge", "get_marketx_edge", "stop_marketx_edge"].includes(operation)) {
      throw new Error("edge_launcher_operation_not_allowed");
    }
    if (!isSessionToken(token)) throw new TypeError("invalid_session_token");
    const request = JSON.stringify({ operation, arguments: { sessionToken: token } });
    let output;
    try {
      output = execFileSync(
        "powershell.exe",
        ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", this.edgeLauncherPath],
        { input: request + "\n", encoding: "utf8", timeout: 30_000, maxBuffer: 64 * 1024, windowsHide: true },
      );
    } catch (error) {
      const rawDetail = error?.stderr?.toString?.("utf8")?.trim() || error?.stdout?.toString?.("utf8")?.trim();
      let detail = rawDetail;
      if (rawDetail) {
        try { detail = JSON.parse(rawDetail.split(/\r?\n/).filter(Boolean).at(-1))?.error || rawDetail; } catch {}
      }
      throw new Error(detail || "edge_launcher_operation_failed");
    }
    return parseJsonLine(output, "edge_launcher_empty_response", "edge_launcher_invalid_response");
  }

  start() {
    const previous = this.#runBash("status");
    if (isSessionToken(previous.sessionToken)) {
      let edge = null;
      try { edge = this.#runEdge("get_marketx_edge", previous.sessionToken); } catch {}
      if (previous.running && edge?.running && positiveProcessId(previous.pid) &&
          validProcessSet(edge.processId, edge.windowProcessIds)) {
        return {
          started: false, running: true, sessionToken: previous.sessionToken,
          processId: edge.processId, windowProcessIds: edge.windowProcessIds, viteProcessId: previous.pid, name: APP_WINDOW_TITLE,
        };
      }
      let cleanupError;
      try { this.#runEdge("stop_marketx_edge", previous.sessionToken); } catch (error) { cleanupError = error; }
      try { this.#runBash("stop"); } catch (error) { cleanupError ??= error; }
      if (cleanupError) throw cleanupError;
    }

    const vite = this.#runBash("start");
    if (!vite.running || !isSessionToken(vite.sessionToken) || !positiveProcessId(vite.pid)) {
      if (vite.sessionToken && isSessionToken(vite.sessionToken)) this.#runBash("stop");
      throw new Error("managed_vite_identity_missing");
    }
    try {
      const edge = this.#runEdge("start_marketx_edge", vite.sessionToken);
      if (!edge.running || !validProcessSet(edge.processId, edge.windowProcessIds)) throw new Error("managed_edge_identity_missing");
      return {
        started: Boolean(vite.started || edge.started),
        running: true,
        sessionToken: vite.sessionToken,
        processId: edge.processId,
        windowProcessIds: edge.windowProcessIds,
        viteProcessId: vite.pid,
        name: APP_WINDOW_TITLE,
      };
    } catch (error) {
      try { this.#runEdge("stop_marketx_edge", vite.sessionToken); } catch {}
      try { this.#runBash("stop"); } catch {}
      throw error;
    }
  }

  status() {
    const vite = this.#runBash("status");
    const token = isSessionToken(vite.sessionToken) ? vite.sessionToken : null;
    if (!token) return { running: false, sessionToken: null, processId: null };
    let edge;
    try { edge = this.#runEdge("get_marketx_edge", token); } catch {
      return { running: false, sessionToken: token, processId: null };
    }
    const validEdgeSet = validProcessSet(edge.processId, edge.windowProcessIds);
    const running = Boolean(vite.running && edge.running &&
      positiveProcessId(vite.pid) && positiveProcessId(edge.processId) && validEdgeSet);
    return {
      running,
      sessionToken: token,
      processId: running ? edge.processId : null,
      windowProcessIds: running ? edge.windowProcessIds : [],
      viteProcessId: vite.running ? vite.pid : null,
      name: APP_WINDOW_TITLE,
    };
  }

  stop() {
    const vite = this.#runBash("status");
    const token = isSessionToken(vite.sessionToken) ? vite.sessionToken : null;
    let edgeResult = { stopped: false };
    let edgeError;
    if (token) {
      try { edgeResult = this.#runEdge("stop_marketx_edge", token); } catch (error) { edgeError = error; }
    }
    let viteResult;
    try {
      viteResult = this.#runBash("stop");
    } finally {
      if (edgeError) throw edgeError;
    }
    return {
      stopped: Boolean(viteResult.stopped || edgeResult.stopped),
      running: false,
    };
  }
}

export function createDevLauncher(env = process.env) {
  if (env.AGENT_CONTROL_PROVIDER === "mock" || env.NODE_ENV === "test") return new MockDevLauncher();
  return new FixedDevLauncher();
}
