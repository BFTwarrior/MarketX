import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod/v4";
import {
  APPROVED_ACTION_IDS,
  APPROVED_CLICK_IDS,
  APPROVED_VALUE_IDS,
} from "./allowlist.js";
import { AutomationSession } from "./automation-session.js";
import { createAutomationProvider } from "./provider.js";
import { createDevLauncher } from "./dev-launcher.js";

const WindowHandle = z.number().int().positive().max(2_147_483_647);
const ProcessId = z.number().int().positive().max(2_147_483_647);
const ClickId = z.enum(APPROVED_CLICK_IDS);
const ValueId = z.enum(APPROVED_VALUE_IDS);
const ActionId = z.enum(APPROVED_ACTION_IDS);
const ElementId = ActionId;
const Role = z.string().min(1).max(80);

function toolResult(value) {
  return {
    content: [{ type: "text", text: JSON.stringify(value) }],
    structuredContent: value,
  };
}

function safeError(error) {
  const message = String(error?.message ?? "");
  return /^[a-z0-9_]+$/.test(message) ? message : "operation_failed";
}

function failure(error) {
  return { isError: true, content: [{ type: "text", text: safeError(error) }] };
}

function register(server, name, config, handler) {
  server.registerTool(name, config, async (args) => {
    try {
      return await handler(args);
    } catch (error) {
      return failure(error);
    }
  });
}

export function createServer({
  provider = createAutomationProvider(),
  launcher = createDevLauncher(),
} = {}) {
  const session = new AutomationSession(provider, launcher);
  const server = new McpServer(
    { name: "marketx-agent-control", version: "0.0.1" },
    { capabilities: { tools: {} } },
  );

  register(server, "start_marketx_dev", {
    title: "Start Market X development app",
    description: "Start the fixed Market X development app and authorize only its unique development window.",
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, () => session.startMarketXDev().then(toolResult));

  register(server, "stop_marketx_dev", {
    title: "Stop Market X development app",
    description: "Stop only the fixed Market X development process and clear its UIA authorization.",
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, () => session.stopMarketXDev().then(toolResult));

  register(server, "get_marketx_window", {
    title: "Find authorized Market X development window",
    description: "Return the window created by the fixed development launcher; unrelated Market X windows are not eligible.",
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  }, () => session.getMarketXWindow().then(toolResult));

  register(server, "get_accessibility_tree", {
    title: "Read Market X accessibility tree",
    description: "Read a bounded tree only from the authorized development window. Control values are omitted.",
    inputSchema: z.object({
      windowHandle: WindowHandle,
      processId: ProcessId,
      maxDepth: z.number().int().min(0).max(10).default(5),
      maxNodes: z.number().int().min(1).max(1000).default(250),
    }).strict(),
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  }, (args) => session.getAccessibilityTree(args).then(toolResult));

  register(server, "capture_marketx_window", {
    title: "Capture authorized Market X window",
    description: "Capture the authorized development window as an in-memory PNG.",
    inputSchema: z.object({
      windowHandle: WindowHandle,
      processId: ProcessId,
    }).strict(),
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  }, async (args) => {
    const image = await session.captureMarketXWindow(args);
    return {
      content: [
        { type: "image", mimeType: image.mimeType, data: image.data },
        { type: "text", text: "Market X" },
      ],
    };
  });

  register(server, "click_element", {
    title: "Click approved Market X control",
    description: "Invoke an enabled control by one of the exact approved marketx.agent.* IDs.",
    inputSchema: z.object({
      windowHandle: WindowHandle,
      processId: ProcessId,
      automationId: ClickId,
      role: Role.optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, (args) => session.clickElement(args).then(toolResult));

  register(server, "set_element_value", {
    title: "Set approved Market X input value",
    description: "Set a non-password accessible input by its exact approved automation ID.",
    inputSchema: z.object({
      windowHandle: WindowHandle,
      processId: ProcessId,
      automationId: ValueId,
      value: z.string().max(4096),
      role: Role.optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, (args) => session.setElementValue(args).then(toolResult));

  register(server, "select_element_option", {
    title: "Select approved Market X option",
    description: "Select an option only from a combo box with an exact approved automation ID.",
    inputSchema: z.object({
      windowHandle: WindowHandle,
      processId: ProcessId,
      automationId: ActionId,
      optionName: z.string().min(1).max(200),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, (args) => session.selectElementOption(args).then(toolResult));

  const WaitSelector = z.object({
    automationId: ElementId.optional(),
    name: z.string().min(1).max(200).optional(),
    role: Role.optional(),
  }).strict().refine(
    (selector) => Boolean(selector.automationId || selector.name || selector.role),
    "selector_required",
  );

  register(server, "wait_for_element", {
    title: "Wait for authorized Market X element",
    description: "Wait up to 30 seconds for a matching element inside the authorized development window.",
    inputSchema: z.object({
      windowHandle: WindowHandle,
      processId: ProcessId,
      selector: WaitSelector,
      timeoutMs: z.number().int().min(0).max(30_000).default(5_000),
    }).strict(),
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  }, (args) => session.waitForElement(args).then(toolResult));

  const PointerPoint = z.object({
    windowHandle: WindowHandle,
    processId: ProcessId,
    x: z.number().int().min(0).max(20_000),
    y: z.number().int().min(0).max(20_000),
  });
  const PointerAction = z.discriminatedUnion("action", [
    PointerPoint.extend({ action: z.literal("move") }).strict(),
    PointerPoint.extend({ action: z.literal("click") }).strict(),
    PointerPoint.extend({ action: z.literal("double_click") }).strict(),
    PointerPoint.extend({ action: z.literal("right_click") }).strict(),
    PointerPoint.extend({
      action: z.literal("drag"),
      endX: z.number().int().min(0).max(20_000),
      endY: z.number().int().min(0).max(20_000),
    }).strict(),
    PointerPoint.extend({
      action: z.literal("wheel"),
      delta: z.number().int().min(-1200).max(1200).refine((delta) => delta !== 0),
    }).strict(),
  ]);

  register(server, "pointer_action", {
    title: "Perform authorized Market X pointer action",
    description: "Use client-area-relative pointer input only inside the authorized development window.",
    inputSchema: PointerAction,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, (args) => session.pointerAction(args).then(toolResult));

  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const provider = createAutomationProvider();
  const launcher = createDevLauncher();
  serveStdio(() => createServer({ provider, launcher }), {
    onerror: (error) => process.stderr.write("MCP transport error: " + safeError(error) + "\n"),
  });
}
