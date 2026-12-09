import assert from "node:assert/strict";
import { test } from "node:test";

import type { Drawing } from "../../src/types/drawing";
import { getTool } from "../../src/components/chart/drawing/tools/ToolRegistry";
import "../../src/components/chart/drawing/tools/plugins/RangeTools";
import "../../src/components/chart/drawing/tools/plugins/ChannelVariantsTool";
import "../../src/components/chart/drawing/tools/plugins/AnnotationTools";
import "../../src/components/chart/drawing/tools/plugins/TimeProjectionTools";

const WAVE_A = [
  "priceRange", "dateRange", "datePriceRange", "flatTopBottom", "disjointChannel",
  "note", "callout", "comment", "priceLabel", "signpost", "flag",
  "cyclicLines", "fibTimeZone",
] as const;

function fixture(tool: Drawing["tool"]): Drawing {
  return {
    id: `wave-a-${tool}`, tool, color: "#2962ff", lineWidth: 2,
    fillColor: "#2962ff", opacity: 0.15, text: "Wave A",
    points: [
      { time: 100, price: 120 }, { time: 200, price: 80 },
      { time: 140, price: 60 }, { time: 230, price: 105 },
    ],
  };
}

function context(texts: string[] = []) {
  const target: Record<string, unknown> = {
    canvas: { width: 800, height: 600 },
    measureText: (text: string) => ({ width: text.length * 7 }),
    fillText: (text: string) => texts.push(text),
  };
  return new Proxy(target, {
    get(object, property) {
      if (property in object) return object[property as string];
      return () => undefined;
    },
    set(object, property, value) { object[property as string] = value; return true; },
  }) as unknown as CanvasRenderingContext2D;
}

const projector = { toX: (n: number) => n, toY: (n: number) => n, width: 800, height: 600 };

test("range statistics render only supported selected values, including interval volume", () => {
  const drawing = fixture("datePriceRange");
  drawing.points = [{ time: 100, price: 120 }, { time: 200, price: 80 }];
  drawing.text = "";
  drawing.lineStats = ["priceRange", "percentChange", "pips", "barsRange", "dateTimeRange", "volume"];
  const labels: string[] = [];
  getTool("datePriceRange")!.render(context(labels), drawing, {
    ...projector,
    barIntervalSeconds: 50,
    market: {
      symbol: "TEST",
      tickSize: 0.01,
      pricePrecision: 2,
      candles: [
        { time: 100, close: 120, high: 120, low: 120, volume: 2 },
        { time: 150, close: 100, high: 101, low: 99, volume: 3 },
        { time: 200, close: 80, high: 80, low: 80, volume: 5 },
        { time: 250, close: 70, high: 70, low: 70, volume: 100 },
      ],
    },
  }, false);
  assert.equal(labels[0], "-40 · -33.33% · -4,000 pips · 2 bars · 1m 40s · 10");
});

test("range statistics apply the configured label text and background styles", () => {
  const events: Array<{ type: "background" | "text"; color: string; alpha: number; font: string }> = [];
  const target: Record<string, unknown> = {
    canvas: { width: 800, height: 600 },
    measureText: (text: string) => ({ width: text.length * 7 }),
    globalAlpha: 1,
    fillStyle: "",
    font: "",
    fill() {
      events.push({ type: "background", color: String(target.fillStyle), alpha: Number(target.globalAlpha), font: String(target.font) });
    },
    fillText() {
      events.push({ type: "text", color: String(target.fillStyle), alpha: Number(target.globalAlpha), font: String(target.font) });
    },
  };
  const context = new Proxy(target, {
    get(object, property) {
      if (property in object) return object[property as string];
      return () => undefined;
    },
    set(object, property, value) { object[property as string] = value; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const drawing = fixture("priceRange");
  drawing.points = [{ time: 100, price: 120 }, { time: 200, price: 80 }];
  drawing.text = "";
  drawing.statsLabelTextColor = "#123456";
  drawing.statsLabelOpacity = 0.4;
  drawing.statsLabelFontSize = 16;
  drawing.statsLabelBackgroundColor = "#abcdef";
  drawing.statsLabelBackgroundOpacity = 0.25;
  getTool("priceRange")!.render(context, drawing, projector, false);

  assert.equal(events[0].type, "background");
  assert.equal(events[0].color, "#abcdef");
  assert.equal(events[0].alpha, 0.25);
  assert.match(events[0].font, /^500 16px /);
  assert.equal(events[1].type, "text");
  assert.equal(events[1].color, "#123456");
  assert.equal(events[1].alpha, 0.4);
  assert.match(events[1].font, /^500 16px /);
});

test("Phase 8 Wave A has complete render, bounds, move, anchor, and persistence-safe fixtures", () => {
  for (const tool of WAVE_A) {
    const adapter = getTool(tool);
    assert.ok(adapter, `${tool} adapter`);
    const drawing = fixture(tool);
    drawing.points = drawing.points.slice(0, adapter.minPoints);
    assert.doesNotThrow(() => adapter.render(context(), drawing, projector, true), tool);
    const bounds = adapter.boundingBox(drawing, projector.toX, projector.toY);
    assert.ok(bounds, `${tool} bounds`);
    assert.ok([bounds.x, bounds.y, bounds.w, bounds.h].every(Number.isFinite), `${tool} finite bounds`);
    // flatTopBottom mirrors TradingView's four visual handles: the two sloped
    // ends plus both ends of the horizontal level (one stored level anchor).
    const expectedAnchors = tool === "flatTopBottom" ? 4 : drawing.points.length;
    assert.equal(adapter.getAnchors(drawing, projector.toX, projector.toY).length, expectedAnchors);
    const moved = adapter.move(drawing.points, { time: 150, price: 150 }, { time: 100, price: 100 });
    assert.equal(moved.length, drawing.points.length);
    assert.doesNotThrow(() => JSON.parse(JSON.stringify(drawing)));
  }
});

test("range, channel, annotation, and time families expose selectable visible geometry", () => {
  for (const [tool, hitPoint] of [
    ["datePriceRange", { x: 150, y: 100 }],
    ["flatTopBottom", { x: 150, y: 100 }],
    ["disjointChannel", { x: 150, y: 100 }],
    ["note", { x: 125, y: 95 }],
    ["callout", { x: 200, y: 80 }],
    ["cyclicLines", { x: 200, y: 300 }],
    ["fibTimeZone", { x: 300, y: 300 }],
  ] as const) {
    const adapter = getTool(tool)!;
    const drawing = fixture(tool);
    drawing.points = drawing.points.slice(0, adapter.minPoints);
    assert.ok(adapter.hitTest(drawing, hitPoint.x, hitPoint.y, projector.toX, projector.toY).length > 0, tool);
  }
});

test("callout leader line is selectable outside its text box", () => {
  const adapter = getTool("callout")!;
  const drawing = fixture("callout");
  drawing.points = drawing.points.slice(0, adapter.minPoints);
  assert.ok(
    adapter
      .hitTest(drawing, 150, 100, projector.toX, projector.toY)
      .some((hit) => hit.target === "body"),
    "the rendered callout connector must share the body hit contract",
  );
});

test("channel variant fill and additional anchors share resize geometry", () => {
  const flat: Drawing = {
    ...fixture("flatTopBottom"),
    fillColor: "#2962ff",
    points: [
      { time: 100, price: 120 },
      { time: 220, price: 100 },
      { time: 160, price: 60 },
    ],
  };
  assert.ok(
    getTool("flatTopBottom")!
      .hitTest(flat, 160, 90, projector.toX, projector.toY)
      .some((hit) => hit.target === "body"),
    "flat channel visible fill must be selectable",
  );
  const distantControl: Drawing = {
    ...flat,
    points: [flat.points[0], flat.points[1], { time: 300, price: 60 }],
  };
  const flatBounds = getTool("flatTopBottom")!.boundingBox(
    distantControl,
    projector.toX,
    projector.toY,
  )!;
  // TradingView projects the level handle onto the horizontal side, so the
  // visible handles (both ends of the flat line) must stay inside the culling
  // bounds even when the stored level anchor was clicked far to the right.
  for (const anchor of getTool("flatTopBottom")!.getAnchors(
    distantControl,
    projector.toX,
    projector.toY,
  )) {
    assert.ok(
      anchor.x != null && anchor.y != null
        && anchor.x >= flatBounds.x && anchor.x <= flatBounds.x + flatBounds.w
        && anchor.y >= flatBounds.y && anchor.y <= flatBounds.y + flatBounds.h,
      "the visible flat level handle must participate in spatial culling bounds",
    );
  }

  const disjoint: Drawing = {
    ...fixture("disjointChannel"),
    fillColor: "#2962ff",
    points: [
      { time: 100, price: 120 },
      { time: 220, price: 100 },
      { time: 100, price: 60 },
      { time: 220, price: 40 },
    ],
  };
  const adapter = getTool("disjointChannel")!;
  const thirdHit = adapter.hitTest(
    disjoint,
    100,
    60,
    projector.toX,
    projector.toY,
  ).find((hit) => hit.anchorIndex === 2);
  assert.ok(thirdHit && thirdHit.target !== "body");
  const resized = adapter.moveAnchor(disjoint.points, 2, { time: 90, price: 55 });
  assert.deepEqual(resized[0], disjoint.points[0]);
  assert.deepEqual(resized[1], disjoint.points[1]);
  assert.deepEqual(resized[2], { time: 90, price: 55 });
  assert.ok(
    adapter
      .hitTest(disjoint, 160, 80, projector.toX, projector.toY)
      .some((hit) => hit.target === "body"),
    "disjoint channel visible fill must be selectable",
  );
});

test("Price Range extension participates in hit testing and spatial bounds", () => {
  const adapter = getTool("priceRange")!;
  const drawing: Drawing = {
    ...fixture("priceRange"),
    extend: "right",
    fillColor: "transparent",
    points: [
      { time: 100, price: 120 },
      { time: 200, price: 40 },
    ],
  };
  assert.ok(
    adapter
      .hitTest(drawing, 600, 120, projector.toX, projector.toY)
      .some((hit) => hit.target === "body"),
    "rendered extended price line must be selectable",
  );
  const bounds = adapter.boundingBox(drawing, projector.toX, projector.toY)!;
  assert.ok(bounds.x + bounds.w > 600, "extended line must survive viewport culling");
  assert.equal(
    adapter
      .hitTest(drawing, 600, 80, projector.toX, projector.toY)
      .some((hit) => hit.target === "body"),
    false,
    "transparent range interior must not be selectable",
  );
});

test("Date Range extends vertically, while Date and Price Range has no extension option", () => {
  const adapter = getTool("dateRange")!;
  const drawing: Drawing = {
    ...fixture("dateRange"),
    extend: "both",
    fillColor: "transparent",
    points: [{ time: 100, price: 120 }, { time: 200, price: 80 }],
  };
  assert.ok(
    adapter.hitTest(drawing, 100, 400, projector.toX, projector.toY)
      .some((hit) => hit.target === "body"),
    "extended date boundary remains selectable outside its original price span",
  );
  const bounds = adapter.boundingBox(drawing, projector.toX, projector.toY)!;
  assert.ok(bounds.y < 0 && bounds.y + bounds.h > 600, "vertical extension stays in spatial bounds");
});

test("Date Range top and bottom extension toggles work independently with reversed anchors", () => {
  const adapter = getTool("dateRange")!;
  const reversed: Drawing = {
    ...fixture("dateRange"),
    fillColor: "transparent",
    points: [{ time: 200, price: 80 }, { time: 100, price: 120 }],
  };
  const topOnly = { ...reversed, extend: "left" as const };
  const topBounds = adapter.boundingBox(topOnly, projector.toX, projector.toY)!;
  assert.equal(topBounds.y, -100_024, "top extension keeps the pane-sized spatial-index fallback plus hit-test padding");
  assert.ok(
    adapter.hitTest(topOnly, 100, 0, projector.toX, projector.toY)
      .some((hit) => hit.target === "body"),
    "top extension remains selectable at the upper viewport edge despite reversed anchor order",
  );
  assert.equal(
    adapter.hitTest(topOnly, 200, 600, projector.toX, projector.toY)
      .some((hit) => hit.target === "body"),
    false,
    "top-only extension does not extend the bottom boundary",
  );

  const bottomOnly = { ...reversed, extend: "right" as const };
  const bottomBounds = adapter.boundingBox(bottomOnly, projector.toX, projector.toY)!;
  assert.equal(bottomBounds.y + bottomBounds.h, 100_024, "bottom extension keeps the pane-sized spatial-index fallback plus hit-test padding");
  assert.ok(
    adapter.hitTest(bottomOnly, 200, 600, projector.toX, projector.toY)
      .some((hit) => hit.target === "body"),
    "bottom extension remains selectable at the lower viewport edge despite reversed anchor order",
  );
  assert.equal(
    adapter.hitTest(bottomOnly, 100, 0, projector.toX, projector.toY)
      .some((hit) => hit.target === "body"),
    false,
    "bottom-only extension does not extend the top boundary",
  );
});

test("Date and Price Range paints its four boundary edges once", () => {
  const calls: string[] = [];
  const target: Record<string, unknown> = {
    canvas: { width: 800, height: 600 },
    measureText: () => ({ width: 0 }),
    fillRect: () => calls.push("fillRect"),
    stroke: () => calls.push("stroke"),
    strokeRect: () => calls.push("strokeRect"),
  };
  const context = new Proxy(target, {
    get(object, property) {
      if (property in object) return object[property as string];
      return () => undefined;
    },
    set(object, property, value) { object[property as string] = value; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const drawing: Drawing = {
    ...fixture("datePriceRange"),
    fillColor: "transparent",
    text: "",
    lineStats: [],
    points: [{ time: 100, price: 120 }, { time: 200, price: 80 }],
  };

  getTool("datePriceRange")!.render(context, drawing, projector, false);
  assert.equal(calls.filter((call) => call === "stroke").length, 2);
  assert.equal(calls.filter((call) => call === "strokeRect").length, 0,
    "the horizontal and vertical paths already cover all four edges");
});

test("Cyclic Lines hit testing covers every rendered bounded repetition", () => {
  const drawing: Drawing = {
    ...fixture("cyclicLines"),
    points: [
      { time: 100, price: 120 },
      { time: 101, price: 80 },
    ],
  };
  assert.ok(
    getTool("cyclicLines")!
      .hitTest(drawing, 300, 200, projector.toX, projector.toY)
      .some((hit) => hit.target === "body"),
    "a visible repetition after index 128 must remain selectable",
  );
});
