import assert from "node:assert/strict";
import { test } from "node:test";

import type { Drawing } from "../../src/types/drawing";
import { getTool } from "../../src/components/chart/drawing/tools/ToolRegistry";
import {
  channelBodyHits,
  channelBounds,
  projectChannel,
  projectChannelLevels,
} from "../../src/components/chart/drawing/tools/plugins/channelGeometry";
import "../../src/components/chart/drawing/tools/plugins/ChannelTool";
import "../../src/components/chart/drawing/tools/plugins/LevelFanTools";

const project = (value: number) => value;

function channel(points: Drawing["points"]): Drawing {
  return {
    id: "channel-test",
    tool: "channel",
    color: "#2962ff",
    lineWidth: 2,
    points,
  };
}

test("three-anchor channel sides are parallel and the second side is hittable", () => {
  const drawing = channel([
    { time: 10, price: 10 },
    { time: 110, price: 60 },
    { time: 40, price: 100 },
  ]);
  const geometry = projectChannel(drawing, project, project);
  assert.ok(geometry);
  assert.equal(geometry.legacy, false);

  const baseDelta = {
    x: geometry.baseline.b.x - geometry.baseline.a.x,
    y: geometry.baseline.b.y - geometry.baseline.a.y,
  };
  const parallelDelta = {
    x: geometry.parallel.b.x - geometry.parallel.a.x,
    y: geometry.parallel.b.y - geometry.parallel.a.y,
  };
  assert.deepEqual(parallelDelta, baseDelta);
  assert.deepEqual(geometry.parallel, {
    a: { x: 10, y: 85 },
    b: { x: 110, y: 135 },
  });
  // The third data-coordinate anchor lies on the same canonical line used by
  // dynamic channel alerts (x=40 is 30% of the baseline span).
  assert.equal(
    geometry.parallel.a.y +
      (geometry.parallel.b.y - geometry.parallel.a.y) * 0.3,
    100,
  );

  const middle = {
    x: (geometry.parallel.a.x + geometry.parallel.b.x) / 2,
    y: (geometry.parallel.a.y + geometry.parallel.b.y) / 2,
  };
  assert.equal(channelBodyHits(drawing, geometry, middle.x, middle.y).length, 1);
});

test("custom channel levels interpolate, extend, and participate in bounds", () => {
  const drawing: Drawing = {
    ...channel([
      { time: 10, price: 10 },
      { time: 110, price: 10 },
      { time: 10, price: 110 },
    ]),
    extend: "both",
    channelLevels: [
      { value: 0, enabled: true },
      { value: 0.25, enabled: true, color: "#f00" },
      { value: 1, enabled: false },
    ],
  };
  const geometry = projectChannel(drawing, project, project);
  const levels = projectChannelLevels(drawing, geometry);
  assert.equal(levels.length, 2);
  assert.equal(levels[1].value, 0.25);
  assert.equal(levels[1].color, "#f00");
  assert.equal(levels[1].segment.a.y, 35);
  assert.ok(levels[1].segment.a.x < -1000);
  const bounds = channelBounds(geometry, undefined, drawing);
  assert.ok(bounds && bounds.w > 100000);
});

test("legacy two-point channel keeps its historical projected secondary line", () => {
  const drawing = channel([
    { time: 10, price: 20 },
    { time: 110, price: 70 },
  ]);
  const geometry = projectChannel(drawing, project, project);
  assert.ok(geometry);
  assert.equal(geometry.legacy, true);
  assert.deepEqual(geometry.parallel, {
    a: { x: 10, y: 120 },
    b: { x: 110, y: 70 },
  });
  const bounds = channelBounds(geometry);
  assert.ok(bounds && bounds.w < 200 && bounds.h < 200);
});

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

const projector = { toX: project, toY: project, width: 800, height: 600 };

test("parallel channel extend reaches render, hit and bounds", () => {
  const adapter = getTool("channel");
  assert.ok(adapter);
  const drawing = {
    ...channel([
      { time: 10, price: 10 },
      { time: 110, price: 10 },
      { time: 10, price: 60 },
    ]),
    extend: "right" as const,
  };
  const recording = recordingContext();
  adapter.render(recording.context, drawing, projector, false);
  const lineEnds = recording.calls
    .filter((call) => call.method === "lineTo")
    .map((call) => Number(call.args[0]));
  assert.ok(lineEnds.some((x) => x > 1000), "channel render extends right");

  const geometry = projectChannel(drawing, project, project);
  assert.ok(channelBodyHits(drawing, geometry, 600, 10).length > 0);
  const bounds = adapter.boundingBox(drawing, project, project);
  assert.ok(bounds && bounds.w > 100000);
});

test("fib channel extend reaches render, hit and bounds", () => {
  const adapter = getTool("fibChannel");
  assert.ok(adapter);
  const drawing: Drawing = {
    id: "fib-channel-extend",
    tool: "fibChannel",
    color: "#2962ff",
    lineWidth: 1.5,
    points: [
      { time: 10, price: 10 },
      { time: 110, price: 10 },
      { time: 10, price: 60 },
    ],
    extend: "right",
  };
  const recording = recordingContext();
  adapter.render(recording.context, drawing, projector, false);
  const lineEnds = recording.calls
    .filter((call) => call.method === "lineTo")
    .map((call) => Number(call.args[0]));
  assert.ok(lineEnds.some((x) => x > 1000), "fib channel render extends right");

  const geometry = projectChannel(drawing, project, project);
  assert.ok(geometry);
  const hits = adapter.hitTest(drawing, 600, 10 + 50 * 0.618, project, project);
  assert.ok(hits.some((hit) => hit.target === "body"));
  const bounds = adapter.boundingBox(drawing, project, project);
  assert.ok(bounds && bounds.w > 100000);
});
