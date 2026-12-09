import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import { MOCK_SESSION_TOKEN } from "../src/allowlist.js";

const serverPath = fileURLToPath(new URL("../src/server.js", import.meta.url));

function startMcpHarness(t) {
  const child = spawn(process.execPath, [serverPath], {
    env: { ...process.env, NODE_ENV: "test", AGENT_CONTROL_PROVIDER: "mock" },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const readline = createInterface({ input: child.stdout });
  const queue = [];
  const waiters = [];
  let stderr = "";

  readline.on("line", (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      child.kill();
      throw new Error("invalid MCP stdout line: " + line);
    }
    const waiter = waiters.shift();
    if (waiter) waiter(message);
    else queue.push(message);
  });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { stderr += chunk; });

  function receive() {
    if (queue.length) return Promise.resolve(queue.shift());
    return new Promise((resolve) => waiters.push(resolve));
  }

  function request(id, method, params = {}) {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    return receive();
  }

  function notify(method, params = {}) {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  }

  t.after(async () => {
    child.stdin.end();
    if (child.exitCode === null) {
      await Promise.race([
        new Promise((resolve) => child.once("exit", resolve)),
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]);
    }
    if (child.exitCode === null) child.kill();
    readline.close();
  });

  return { request, notify, get stderr() { return stderr; } };
}

test("stdio MCP exposes only the allowlisted development and UIA tools", async (t) => {
  const client = startMcpHarness(t);
  const initialized = await client.request(1, "initialize", {
    protocolVersion: LATEST_PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: "agent-control-test", version: "1.0.0" },
  });
  assert.equal(initialized.id, 1);
  client.notify("notifications/initialized");

  const listed = await client.request(2, "tools/list");
  const names = listed.result.tools.map((tool) => tool.name).sort();
  assert.deepEqual(names, [
    "capture_marketx_window",
    "click_element",
    "get_accessibility_tree",
    "get_marketx_window",
    "pointer_action",
    "select_element_option",
    "set_element_value",
    "start_marketx_dev",
    "stop_marketx_dev",
    "wait_for_element",
  ].sort());

  const beforeStart = await client.request(3, "tools/call", {
    name: "get_marketx_window",
    arguments: {},
  });
  assert.equal(beforeStart.result.structuredContent.found, false);

  const unauthorizedClick = await client.request(4, "tools/call", {
    name: "click_element",
    arguments: {
      windowHandle: 4242,
      processId: 42420,
      automationId: "marketx.agent.symbol-search-button",
    },
  });
  assert.equal(unauthorizedClick.result.isError, true);

  const started = await client.request(5, "tools/call", {
    name: "start_marketx_dev",
    arguments: {},
  });
  const window = started.result.structuredContent.window;
  assert.equal(window.name, "Market X");
  assert.equal(window.windowHandle, 4242);
  assert.equal(window.processId, 42420);
  assert.equal(JSON.stringify(started.result.structuredContent).includes("Agent Dev"), false);
  assert.equal(JSON.stringify(started.result.structuredContent).includes(MOCK_SESSION_TOKEN), false);

  const current = await client.request(6, "tools/call", {
    name: "get_marketx_window",
    arguments: {},
  });
  assert.equal(current.result.structuredContent.windowHandle, 4242);

  const clickResult = await client.request(7, "tools/call", {
    name: "click_element",
    arguments: {
      windowHandle: 4242,
      processId: 42420,
      automationId: "marketx.agent.symbol-search-button",
    },
  });
  assert.equal(clickResult.result.structuredContent.clicked, true);

  const valueResult = await client.request(8, "tools/call", {
    name: "set_element_value",
    arguments: {
      windowHandle: 4242,
      processId: 42420,
      automationId: "marketx.agent.symbol-search-input",
      value: "ETHUSDT",
    },
  });
  assert.equal(valueResult.result.structuredContent.set, true);

  const profileClick = await client.request(9, "tools/call", {
    name: "click_element",
    arguments: {
      windowHandle: 4242,
      processId: 42420,
      automationId: "marketx.agent.profile-menu-button",
    },
  });
  assert.equal(profileClick.result.structuredContent.clicked, true);

  const themeClick = await client.request(18, "tools/call", {
    name: "click_element",
    arguments: {
      windowHandle: 4242,
      processId: 42420,
      automationId: "marketx.agent.theme-toggle",
      role: "menuitemcheckbox",
    },
  });
  assert.equal(themeClick.result.structuredContent.clicked, true);

  const selectionDenied = await client.request(10, "tools/call", {
    name: "select_element_option",
    arguments: {
      windowHandle: 4242,
      processId: 42420,
      automationId: "marketx.agent.theme-toggle",
      optionName: "Light",
    },
  });
  assert.equal(selectionDenied.result.isError, true);

  const treeResult = await client.request(19, "tools/call", {
    name: "get_accessibility_tree",
    arguments: { windowHandle: 4242, processId: 42420 },
  });
  assert.equal(JSON.stringify(treeResult.result.structuredContent).includes(MOCK_SESSION_TOKEN), false);

  const imageResult = await client.request(11, "tools/call", {
    name: "capture_marketx_window",
    arguments: { windowHandle: 4242, processId: 42420 },
  });
  assert.equal(imageResult.result.content[0].type, "image");

  const unknownPrefixedId = await client.request(12, "tools/call", {
    name: "click_element",
    arguments: {
      windowHandle: 4242,
      processId: 42420,
      automationId: "marketx.agent.not-approved",
    },
  });
  assert.ok(unknownPrefixedId.error || unknownPrefixedId.result?.isError);

  const oldPrefixOnlyId = await client.request(13, "tools/call", {
    name: "click_element",
    arguments: {
      windowHandle: 4242,
      processId: 42420,
      automationId: "marketx.agent.theme-select",
    },
  });
  assert.ok(oldPrefixOnlyId.error || oldPrefixOnlyId.result?.isError);

  const pointerClick = await client.request(14, "tools/call", {
    name: "pointer_action",
    arguments: { windowHandle: 4242, processId: 42420, action: "right_click", x: 120, y: 180 },
  });
  assert.equal(pointerClick.result.structuredContent.action, "right_click");
  const pointerOutside = await client.request(20, "tools/call", {
    name: "pointer_action",
    arguments: { windowHandle: 4242, processId: 42420, action: "click", x: 1440, y: 10 },
  });
  assert.equal(pointerOutside.result.isError, true);
  assert.match(pointerOutside.result.content[0].text, /pointer_outside_marketx_client_area/);

  const injectedCommand = await client.request(15, "tools/call", {
    name: "get_marketx_window",
    arguments: { command: "whoami" },
  });
  assert.ok(injectedCommand.error || injectedCommand.result?.isError);
  assert.equal(client.stderr.includes("whoami"), false);

  const stopped = await client.request(16, "tools/call", {
    name: "stop_marketx_dev",
    arguments: {},
  });
  assert.equal(stopped.result.structuredContent.running, false);
  const afterStop = await client.request(17, "tools/call", {
    name: "get_marketx_window",
    arguments: {},
  });
  assert.equal(afterStop.result.structuredContent.found, false);
});

test("mock launcher rejects unknown command arguments", async (t) => {
  const client = startMcpHarness(t);
  await client.request(1, "initialize", {
    protocolVersion: LATEST_PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: "agent-control-test", version: "1.0.0" },
  });
  client.notify("notifications/initialized");

  const injectedCommand = await client.request(2, "tools/call", {
    name: "start_marketx_dev",
    arguments: { command: "whoami" },
  });
  assert.ok(injectedCommand.error || injectedCommand.result?.isError);
});
