import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DEFAULT_FIB_LEVELS,
  type Drawing,
} from "../../src/types/drawing";
import { getTool } from "../../src/components/chart/drawing/tools/ToolRegistry";
import {
  fibLevelPrice,
  projectFibLevels,
  visibleFibLabels,
} from "../../src/components/chart/drawing/tools/plugins/fibGeometry";
import "../../src/components/chart/drawing/tools/plugins/FibTool";
import "../../src/components/chart/drawing/tools/plugins/FibRetracementTool";
import "../../src/components/chart/drawing/tools/plugins/FibExtensionTool";

function drawing(tool: "fib" | "fibRetracement" | "fibExtension"): Drawing {
  return {
    id: `fixture-${tool}`,
    tool,
    color: "#2962ff",
    lineWidth: 2,
    points: [
      { time: 10, price: 100 },
      { time: 20, price: 200 },
      { time: 30, price: 150 },
    ],
  };
}

test("legacy fib and retracement use the same level projection", () => {
  const legacy = projectFibLevels(drawing("fib"), (price) => price, "retracement");
  const modern = projectFibLevels(
    drawing("fibRetracement"),
    (price) => price,
    "retracement",
  );
  assert.deepEqual(
    legacy.map(({ level, price, y }) => [level.value, price, y]),
    modern.map(({ level, price, y }) => [level.value, price, y]),
  );
});

test("retracement log calculation and extension origin share explicit formulas", () => {
  const retracement = { ...drawing("fibRetracement"), fibLogScale: true };
  assert.ok(
    Math.abs(fibLevelPrice(retracement, 0.5, "retracement") - Math.sqrt(20000)) <
      1e-10,
  );
  assert.equal(fibLevelPrice(drawing("fibExtension"), 1, "extension"), 250);
});

test("fib label layout culls offscreen and colliding labels deterministically", () => {
  const levels = [{ y: -100 }, { y: 10 }, { y: 15 }, { y: 40 }, { y: 500 }];
  assert.deepEqual(visibleFibLabels(levels, 100, 12), [levels[1], levels[3]]);
});

function recordingContext() {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const fonts: string[] = [];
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
      if (property === "font") fonts.push(String(value));
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { context, calls, fonts };
}

const projector = {
  toX: (value: number) => value,
  toY: (value: number) => value,
  width: 800,
  height: 600,
};

test("fib adapters execute clipping, level rendering, hit, and spatial contracts", () => {
  assert.deepEqual(
    [1.272, 1.414, 1.618, 2.618, 4.236].filter((value) =>
      DEFAULT_FIB_LEVELS.some((level) => level.value === value),
    ),
    [1.272, 1.414, 1.618, 2.618, 4.236],
  );

  for (const tool of ["fib", "fibRetracement"] as const) {
    const adapter = getTool(tool);
    assert.ok(adapter);
    const fixture = drawing(tool);
    const recording = recordingContext();
    adapter.render(recording.context, fixture, projector, true);
    const methods = recording.calls.map((call) => call.method);
    assert.ok(methods.includes("clip"), `${tool}: price-scale guard clip`);
    assert.ok(methods.includes("fillRect"), `${tool}: background bands`);
    assert.ok(methods.includes("stroke"), `${tool}: guide and level strokes`);
    assert.ok(methods.includes("fillText"), `${tool}: measured labels`);
    assert.ok(
      recording.fonts.every((font) => !font.includes("var(--")),
      `${tool}: canvas fonts must be concrete CSS font strings`,
    );
    assert.ok(
      adapter
        .hitTest(fixture, 15, 161.8, projector.toX, projector.toY)
        .some((hit) => hit.target === "body"),
      `${tool}: visible 0.618 level is selectable`,
    );
    const bounds = adapter.boundingBox(fixture, projector.toX, projector.toY);
    assert.ok(bounds);
    assert.ok(bounds.y + bounds.h >= 523.6, `${tool}: external levels are bounded`);
  }
});

test("fib retracement extend is honoured by render, hit test and bounds", () => {
  const adapter = getTool("fibRetracement");
  assert.ok(adapter);
  const fixture = { ...drawing("fibRetracement"), extend: "right" as const };
  const recording = recordingContext();
  adapter.render(recording.context, fixture, projector, false);

  // Render clips at the price-scale guard and extends level lines to the
  // usable right edge.
  const lineEnds = recording.calls
    .filter((call) => call.method === "lineTo")
    .map((call) => Number(call.args[0]));
  assert.ok(lineEnds.some((x) => Math.abs(x - 688) < 1e-9), "render reaches usable right edge");

  // Hit testing uses the same retracement range: a click beyond the second
  // anchor but on the 0.618 level is selectable.
  const hits = adapter.hitTest(fixture, 600, 161.8, projector.toX, projector.toY);
  assert.ok(hits.some((hit) => hit.target === "body"));

  // Bounds cover the extended range (legacy fib uses the finite 100k span
  // until the shared viewport-aware bounds work lands).
  const bounds = adapter.boundingBox(fixture, projector.toX, projector.toY);
  assert.ok(bounds);
  assert.ok(bounds.x + bounds.w > 100_000);
  assert.ok(bounds.x <= 600 && bounds.x + bounds.w >= 600);
});

test("legacy fib retracement without new fields keeps fallback font and levels", () => {
  const adapter = getTool("fibRetracement");
  assert.ok(adapter);
  const fixture = drawing("fibRetracement"); // no fontSize / fibLevels / alignment
  const recording = recordingContext();
  adapter.render(recording.context, fixture, projector, false);
  assert.ok(recording.fonts.some((font) => font.includes("12px")));
  const levels = projectFibLevels(fixture, (price) => price, "retracement");
  assert.equal(levels.length, DEFAULT_FIB_LEVELS.filter((level) => level.enabled).length);

  // An explicit legacy-equivalent payload (12px + factory levels) must paint
  // exactly like the field-less object, proving new fields did not change it.
  const explicit = {
    ...fixture,
    fontSize: 12,
    fibLevels: DEFAULT_FIB_LEVELS.map((level) => ({ ...level })),
  };
  const explicitRecording = recordingContext();
  adapter.render(explicitRecording.context, explicit, projector, false);
  assert.deepEqual(explicitRecording.calls, recording.calls);
  assert.deepEqual(explicitRecording.fonts, recording.fonts);
});

test("trend-based fib extension owns its third projection anchor", () => {
  const adapter = getTool("fibExtension");
  assert.ok(adapter);
  const fixture = drawing("fibExtension");
  assert.equal(adapter.maxPoints, 3);
  assert.deepEqual(
    adapter
      .getAnchors(fixture, projector.toX, projector.toY)
      .map(({ index, target }) => ({ index, target })),
    [
      { index: 0, target: "p1" },
      { index: 1, target: "p2" },
      { index: 2, target: "p3" },
    ],
  );
  const moved = adapter.moveAnchor(fixture.points, 2, { time: 40, price: 125 });
  assert.deepEqual(moved[2], { time: 40, price: 125 });
  assert.ok(
    adapter
      .hitTest(fixture, 100, 250, projector.toX, projector.toY)
      .some((hit) => hit.target === "body"),
    "extension levels projected from point C must be selectable",
  );
});

test("fib extension left extend is honoured by render, hit test and bounds", () => {
  const adapter = getTool("fibExtension");
  assert.ok(adapter);
  const fixture = {
    ...drawing("fibExtension"),
    extend: "left" as const,
  };
  const recording = recordingContext();
  adapter.render(recording.context, fixture, projector, false);
  assert.ok(
    recording.calls.some(
      (call) => call.method === "moveTo" && Number(call.args[0]) === 0,
    ),
    "render starts level lines at the left edge",
  );
  assert.ok(
    adapter
      .hitTest(fixture, 0, 250, projector.toX, projector.toY)
      .some((hit) => hit.target === "body"),
    "hit test accepts the left-extended level",
  );
  const bounds = adapter.boundingBox(fixture, projector.toX, projector.toY);
  assert.ok(bounds);
  assert.equal(bounds.x, 0);
});

test("saved fib levels remain authoritative when shortened or extended", () => {
  const fixture = {
    ...drawing("fibExtension"),
    fibLevels: [
      { value: 0.618, enabled: true, color: "#fff" },
      { value: 1.618, enabled: true, color: "#fff" },
    ],
  };
  const levels = projectFibLevels(fixture, (price) => price, "extension");
  assert.deepEqual(levels.map((level) => level.level.value), [0.618, 1.618]);
});
