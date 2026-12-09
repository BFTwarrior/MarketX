import assert from "node:assert/strict";
import { test } from "node:test";

import type { Drawing } from "../../src/types/drawing";
import { getTool } from "../../src/components/chart/drawing/tools/ToolRegistry";
import "../../src/components/chart/drawing/tools/positionRenderer";

function context(texts: string[], axisBands: number[][]): CanvasRenderingContext2D {
  const target: Record<string, unknown> = {
    canvas: { width: 400, height: 240 },
    measureText: (text: string) => ({ width: text.length * 6 }),
    fillText: (text: string) => texts.push(text),
    fillRect: (x: number, y: number, width: number, height: number) => {
      if (x >= 300) axisBands.push([x, y, width, height]);
    },
  };
  return new Proxy(target, {
    get(object, property) {
      if (property in object) return object[property as string];
      return () => undefined;
    },
    set(object, property, value) {
      object[property as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

test("position Price labels only toggles price-axis values, not the in-box stats", () => {
  const adapter = getTool("long");
  assert.ok(adapter);
  const drawing: Drawing = {
    id: "position-price-labels",
    tool: "long",
    color: "#089981",
    lineWidth: 1,
    points: [
      { time: 10, price: 100 },
      { time: 110, price: 130 },
      { time: 110, price: 80 },
    ],
    accountSize: 10_000,
    riskValue: 1,
    riskUnit: "%",
    lotSize: 1,
    leverage: 10,
    alwaysShowStats: true,
  };
  const projector = {
    toX: (time: number) => time,
    toY: (price: number) => 240 - price,
    width: 400,
    height: 240,
    market: {
      symbol: "TEST",
      tickSize: 0.01,
      pricePrecision: 2,
      candles: [{ time: 110, open: 100, high: 131, low: 79, close: 100, volume: 10 }],
    },
  };
  const renderTexts = (showPriceLabels: boolean) => {
    const texts: string[] = [];
    const axisBands: number[][] = [];
    adapter.render(
      context(texts, axisBands),
      { ...drawing, showPriceLabels },
      projector,
      false,
    );
    return { texts, axisBands };
  };

  const hidden = renderTexts(false);
  const hiddenAxis = hidden.texts;
  assert.equal(hiddenAxis.includes("130"), false, "hidden price labels omit the target price-axis badge");
  assert.equal(hiddenAxis.includes("80"), false, "hidden price labels omit the stop price-axis badge");
  assert.equal(hidden.axisBands.length, 0, "hidden price labels omit the colored price-axis bands");
  assert.ok(hiddenAxis.some((text) => text.startsWith("Target:")), `target stats remain on the chart: ${JSON.stringify(hiddenAxis)}`);
  assert.ok(hiddenAxis.some((text) => text.startsWith("Stop:")), `stop stats remain on the chart: ${JSON.stringify(hiddenAxis)}`);

  const shown = renderTexts(true);
  const shownAxis = shown.texts;
  assert.ok(shownAxis.includes("130"), `enabled price labels show the target on the price axis: ${JSON.stringify(shownAxis)}`);
  assert.ok(shownAxis.includes("80"), `enabled price labels show the stop on the price axis: ${JSON.stringify(shownAxis)}`);
  assert.equal(shown.axisBands.length, 2, "enabled price labels show both colored price-axis bands");
});
