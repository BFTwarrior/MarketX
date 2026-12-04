import { spawn } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { probeLoopbackPort, resolvePlaywrightServerAction } from "./playwrightPortGuard.mjs";

const args = process.argv.slice(2);
const portIndex = args.indexOf("--port");
const port = Number(portIndex >= 0 ? args[portIndex + 1] : process.env.PLAYWRIGHT_PORT || 3107);
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error(`Invalid Playwright port: ${String(port)}`);
}

const origin = `http://127.0.0.1:${port}`;
const healthURL = `${origin}/api/test/ready`;
const expectedRoot = path.resolve(process.cwd());
const expectedIdentity = { service: "marketlens", apiVersion: 1, projectRoot: expectedRoot };

async function inspectExistingServer() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1_500);
  try {
    const response = await fetch(healthURL, { signal: controller.signal, cache: "no-store" });
    if (!response.ok) return { reachable: true, compatible: false, detail: `HTTP ${response.status}` };
    const body = await response.json();
    const compatible = body?.service === expectedIdentity.service
      && body?.apiVersion === expectedIdentity.apiVersion
      && path.resolve(String(body?.projectRoot || "")) === expectedIdentity.projectRoot;
    return { reachable: true, compatible, detail: JSON.stringify(body) };
  } catch {
    return { reachable: false, compatible: false, detail: "unreachable" };
  } finally {
    clearTimeout(timer);
  }
}

const portOccupied = await probeLoopbackPort(port);
const existing = portOccupied ? await inspectExistingServer() : null;
const startupAction = resolvePlaywrightServerAction({
  portOccupied,
  reuseRequested: process.env.PLAYWRIGHT_REUSE_SERVER === "1",
  existingServiceCompatible: existing?.compatible ?? false,
});

if (startupAction === "reuse") {
  console.log(`Reusing verified MarketLens test server at ${origin}`);
  setInterval(() => {}, 60_000);
} else {
  await startDedicatedServer();
}

async function startDedicatedServer() {
  const child = spawn(process.execPath, [
    "tools/dev-server.mjs",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ], { cwd: process.cwd(), env: process.env, stdio: "inherit" });

  let stopping = false;
  const stop = (signal) => {
    stopping = true;
    child.kill(signal);
  };
  process.on("SIGINT", () => stop("SIGINT"));
  process.on("SIGTERM", () => stop("SIGTERM"));

  const exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
  if (!stopping && exitCode !== 0) process.exitCode = Number(exitCode);
}
