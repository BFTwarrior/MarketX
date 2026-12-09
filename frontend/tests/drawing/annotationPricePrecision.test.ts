import assert from "node:assert/strict";
import { test } from "node:test";

import type { Drawing } from "../../src/types/drawing";
import type { Projector } from "../../src/components/chart/drawing/drawingRenderer";
import { getTool, TOL } from "../../src/components/chart/drawing/tools/ToolRegistry";
import "../../src/components/chart/drawing/tools/plugins/AnnotationTools";

/**
 * Annotation labels must print the symbol's real tick precision — DOGE trades at
 * 0.00001, so "0.16" is not a DOGE price. The renderer already formats through
 * `formatMarketPrice`; these tests pin that the hit-test and culling geometry
 * agree with the painted string instead of re-deriving a hard-coded 2 decimals.
 */

/** DOGE-style symbol: 5 display decimals, price far below one dollar. */
const DOGE_MARKET = {
  symbol: "BINANCE:DOGEUSDT",
  candles: [],
  pricePrecision: 2,
  tickSize: 0.00001,
} as const;

const toX = (time: number) => time / 15;
const toY = (price: number) => 100 + (price - 0.16) * 10_000;

function projector(market: Projector["market"]): Projector {
  return { toX, toY, width: 800, height: 600, barIntervalSeconds: 60, market };
}

function recordingContext() {
  const renderedText: string[] = [];
  const target: Record<string, unknown> = {
    canvas: { width: 800, height: 600 },
    measureText: (text: string) => ({
      width: text.length * 7,
      actualBoundingBoxAscent: 9,
      actualBoundingBoxDescent: 3,
    }),
    fillText: (text: string) => {
      renderedText.push(text);
    },
  };
  const context = new Proxy(target, {
    get(object, property) {
      if (property in object) return object[property as string];
      return () => {};
    },
    set(object, property, value) {
      object[property as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { context, renderedText };
}

function priceNoteFixture(): Drawing {
  return {
    id: "price-note-doge",
    tool: "priceNote",
    color: "#2962ff",
    lineWidth: 1,
    points: [
      { time: 0, price: 0.16325 },
      { time: 300, price: 0.164 },
    ],
  };
}

function priceLabelFixture(): Drawing {
  return {
    id: "price-label-doge",
    tool: "priceLabel",
    color: "#2962ff",
    lineWidth: 1,
    points: [{ time: 0, price: 0.16325 }],
  };
}

test("price note paints the symbol tick precision exactly once", () => {
  const adapter = getTool("priceNote");
  assert.ok(adapter);

  const recording = recordingContext();
  adapter.render(recording.context, priceNoteFixture(), projector(DOGE_MARKET), false);

  assert.ok(
    recording.renderedText.includes("0.16325"),
    `expected a 5-decimal DOGE price, received ${JSON.stringify(recording.renderedText)}`,
  );
  assert.ok(
    !recording.renderedText.includes("0.16"),
    "the 2-decimal fallback must never reach the canvas",
  );
});

test("price note hit geometry matches the painted 5-decimal label", () => {
  const adapter = getTool("priceNote");
  assert.ok(adapter);
  const drawing = priceNoteFixture();

  // Before any paint the geometry can only fall back to the 2-decimal price.
  const unpainted = adapter.boundingBox(drawing, toX, toY);
  assert.ok(unpainted);

  const recording = recordingContext();
  adapter.render(recording.context, drawing, projector(DOGE_MARKET), false);
  const painted = adapter.boundingBox(drawing, toX, toY);
  assert.ok(painted);

  // "0.16325" is three characters longer than "0.16"; the box must grow with it.
  assert.ok(
    painted.w - unpainted.w > 10,
    `expected the painted box to widen for the extra digits: ${unpainted.w} -> ${painted.w}`,
  );

  // A click on the right third of the visible chip must hit the body.
  const rightEdge = toX(300) + (painted.w - 2 * TOL) / 2;
  const hits = adapter.hitTest(drawing, rightEdge - 4, toY(0.164), toX, toY);
  assert.ok(
    hits.some((hit) => hit.target === "body"),
    `expected the painted chip to be clickable, received ${JSON.stringify(hits)}`,
  );
});

test("price label chip paints and hit-tests the symbol tick precision", () => {
  const adapter = getTool("priceLabel");
  assert.ok(adapter);
  const drawing = priceLabelFixture();

  const unpainted = adapter.boundingBox(drawing, toX, toY);
  assert.ok(unpainted);

  const recording = recordingContext();
  adapter.render(recording.context, drawing, projector(DOGE_MARKET), false);
  assert.ok(
    recording.renderedText.includes("0.16325"),
    `expected a 5-decimal DOGE price, received ${JSON.stringify(recording.renderedText)}`,
  );

  const painted = adapter.boundingBox(drawing, toX, toY);
  assert.ok(painted);
  assert.ok(
    painted.w - unpainted.w > 10,
    `expected the painted box to widen for the extra digits: ${unpainted.w} -> ${painted.w}`,
  );
});

test("annotations without a market context still fall back to 2 decimals", () => {
  const adapter = getTool("priceNote");
  assert.ok(adapter);

  const recording = recordingContext();
  adapter.render(recording.context, priceNoteFixture(), projector(undefined), false);

  assert.ok(
    recording.renderedText.includes("0.16"),
    `expected the documented 2-decimal fallback, received ${JSON.stringify(recording.renderedText)}`,
  );
});
