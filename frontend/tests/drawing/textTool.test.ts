import assert from "node:assert/strict";
import { test } from "node:test";

import type { Drawing } from "../../src/types/drawing";
import { getTool } from "../../src/components/chart/drawing/tools/ToolRegistry";
import "../../src/components/chart/drawing/tools/plugins/TextTool";

function textDrawing(overrides: Partial<Drawing> = {}): Drawing {
  return {
    id: "text-test",
    tool: "text",
    color: "#fff",
    lineWidth: 1,
    fontSize: 13,
    points: [{ time: 10, price: 20 }],
    text: "Hello",
    ...overrides,
  };
}

function recordingContext() {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const target: Record<string, unknown> = {
    canvas: { width: 800, height: 600 },
    measureText: (text: string) => ({ width: text.length * 7 }),
  };
  const context = new Proxy(target, {
    get(object, property) {
      if (property in object) return object[property as string];
      return (...args: unknown[]) => calls.push({ method: String(property), args });
    },
    set(object, property, value) {
      object[property as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { context, calls };
}

const projector = { toX: (value: number) => value, toY: (value: number) => value, width: 800, height: 600 };

test("text wrap inserts lines instead of clipping long mixed CJK/ASCII text", () => {
  const adapter = getTool("text");
  assert.ok(adapter);
  const { context, calls } = recordingContext();
  const drawing = textDrawing({
    fontSize: 13,
    textWrap: true,
    text: "中文测试文本很长 very long text that must wrap without clipping 继续中文",
  });
  adapter.render(context, drawing, projector, false);
  const lines = calls
    .filter((call) => call.method === "fillText")
    .map((call) => String(call.args[0]));
  assert.ok(lines.length > 1);
  for (const line of lines) {
    assert.ok(context.measureText(line).width <= 222, `line overflows: ${line}`);
  }
});

test("an unbroken long token uses the documented forced-break fallback", () => {
  const adapter = getTool("text");
  assert.ok(adapter);
  const { context, calls } = recordingContext();
  const token = "supercalifragilisticexpialidocious".repeat(5);
  adapter.render(
    context,
    textDrawing({ text: token, fontSize: 13, textWrap: true }),
    projector,
    false,
  );
  const lines = calls
    .filter((call) => call.method === "fillText")
    .map((call) => String(call.args[0]));
  assert.ok(lines.length > 1);
  assert.equal(lines.join(""), token);
  for (const line of lines) {
    assert.ok(context.measureText(line).width <= 222);
  }
});

test("text alignment changes canvas text alignment and background/border stay painted", () => {
  const adapter = getTool("text");
  assert.ok(adapter);
  const { context, calls } = recordingContext();
  adapter.render(
    context,
    textDrawing({
      text: "Aligned",
      textHAlign: "right",
      textVAlign: "bottom",
      textBackground: true,
      textBorder: true,
    }),
    projector,
    false,
  );
  assert.equal(context.textAlign, "right");
  assert.equal(context.textBaseline, "top");
  assert.ok(calls.some((call) => call.method === "fillRect"));
  assert.ok(calls.some((call) => call.method === "strokeRect"));
});

test("text color, bold and italic are applied to the canvas font/paint", () => {
  const adapter = getTool("text");
  assert.ok(adapter);
  const { context } = recordingContext();
  adapter.render(
    context,
    textDrawing({ text: "Weight", bold: true, italic: true, textColor: "#ff0000" }),
    projector,
    false,
  );
  assert.ok(String(context.font).includes("bold"));
  assert.ok(String(context.font).includes("italic"));
  assert.equal(String(context.fillStyle).toLowerCase(), "#ff0000");
});

test("missing fontSize renders with the same 13px default exposed by Settings", () => {
  const adapter = getTool("text");
  assert.ok(adapter);
  const { context } = recordingContext();
  const drawing = textDrawing({ text: "default size" });
  delete drawing.fontSize;
  adapter.render(context, drawing, projector, false);
  assert.ok(String(context.font).includes("13px"));
});

test("legacy text without alignment fields keeps the historical left/baseline layout", () => {
  const adapter = getTool("text");
  assert.ok(adapter);
  const { context, calls } = recordingContext();
  adapter.render(context, textDrawing({ text: "legacy" }), projector, false);
  assert.equal(context.textAlign, "left");
  assert.equal(context.textBaseline, "alphabetic");
  const fill = calls.find((call) => call.method === "fillText");
  assert.ok(fill);
  assert.equal(fill.args[1], 10);
  assert.equal(fill.args[2], 20);
});
