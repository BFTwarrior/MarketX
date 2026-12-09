import assert from "node:assert/strict";
import { test } from "node:test";

import type { Drawing } from "../../src/types/drawing";
import type { Projector } from "../../src/components/chart/drawing/drawingRenderer";
import { getTool } from "../../src/components/chart/drawing/tools/ToolRegistry";
import "../../src/components/chart/drawing/tools/plugins/TrendLineTool";
import { type AppLanguage } from "../../src/i18n/localization";

/**
 * Canvas chrome has no React context, so adapters read the interface language
 * from the projector. These tests pin the canvas-text contract: TradingView
 * paints nothing on an empty selected line (the "+ Add text" affordance lives
 * in the DOM toolbar, not on the canvas).
 */

const LANGS = ["en", "zh", "zh-TW", "ja", "vi"] as const satisfies readonly AppLanguage[];

/** An empty trendline: no `text`, so the renderer paints the hint. */
function emptyTrendline(): Drawing {
  return {
    id: "empty-trendline",
    tool: "trendline",
    color: "#2962ff",
    lineWidth: 2,
    points: [
      { time: 0, price: 100 },
      { time: 900, price: 110 },
    ],
  };
}

function recordingContext() {
  const renderedText: string[] = [];
  const target: Record<string, unknown> = {
    canvas: { width: 800, height: 600 },
    measureText: (text: string) => ({ width: text.length * 7 }),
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

function projector(language?: Projector["language"]): Projector {
  return {
    toX: (time: number) => time / 15,
    toY: (price: number) => (price - 100) * 10,
    width: 800,
    height: 600,
    barIntervalSeconds: 60,
    language,
  };
}

test("a selected empty trendline paints no hint — TV shows nothing on the canvas", () => {
  const adapter = getTool("trendline");
  assert.ok(adapter);

  // Measured against TradingView (2026-11-11): a selected line without text
  // shows no "+ Add text" affordance on the canvas; TV reaches the text field
  // through the floating toolbar instead.
  for (const language of LANGS) {
    const recording = recordingContext();
    adapter.render(recording.context, emptyTrendline(), projector(language), true);
    assert.deepEqual(
      recording.renderedText,
      [],
      `${language}: an empty selected line must paint no text`,
    );
  }

  const noLocale = recordingContext();
  adapter.render(noLocale.context, emptyTrendline(), projector(undefined), true);
  assert.deepEqual(noLocale.renderedText, []);
});

test("unselected or already-labelled drawings never paint the hint", () => {
  const adapter = getTool("trendline");
  assert.ok(adapter);

  const unselected = recordingContext();
  adapter.render(unselected.context, emptyTrendline(), projector("ja"), false);
  assert.ok(
    !unselected.renderedText.some((text) => text.startsWith("+ ")),
    `unselected drawings stay clean, received ${JSON.stringify(unselected.renderedText)}`,
  );

  const labelled = recordingContext();
  adapter.render(
    labelled.context,
    { ...emptyTrendline(), text: "突破" },
    projector("ja"),
    true,
  );
  assert.ok(labelled.renderedText.includes("突破"));
  assert.ok(!labelled.renderedText.some((text) => text.startsWith("+ ")));
});
