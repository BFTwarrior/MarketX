import assert from "node:assert/strict";
import { test } from "node:test";

import type { Candle } from "@/types";
import { runStyleDataEffect } from "../../src/components/chart/runtime/runStyleDataEffect.js";
import { lineStyleSeriesOptions } from "../../src/components/chart/runtime/lineStyleSeriesOptions.js";

const candles: Candle[] = [
  { time: 1_700_000_000, open: 100, high: 101, low: 99, close: 100, volume: 1 },
  { time: 1_700_000_060, open: 100, high: 111, low: 99, close: 110, volume: 1 },
];

const USER_LINE_COLOR = "#ff8800";

test("lineColor changes the actual options only for configurable line-family styles", () => {
  const line = lineStyleSeriesOptions("line", USER_LINE_COLOR);
  const markedLine = lineStyleSeriesOptions("lineWithMarkers", USER_LINE_COLOR);
  const stepLine = lineStyleSeriesOptions("stepLine", USER_LINE_COLOR);
  const area = lineStyleSeriesOptions("area", USER_LINE_COLOR);
  const markedLineWithOtherColor = lineStyleSeriesOptions("lineWithMarkers", "#00aa55");
  const areaWithOtherColor = lineStyleSeriesOptions("area", "#00aa55");

  // TradingView measured the plain line as a visible-range cyan→magenta
  // gradient and the step line as fixed magenta; do not replace either with
  // the appearance setting. The marked line and area are solid-color styles.
  assert.equal(line.color, "#2962ff");
  assert.equal(stepLine.color, "#f23687");
  assert.notEqual(line.color, USER_LINE_COLOR);
  assert.notEqual(stepLine.color, USER_LINE_COLOR);
  assert.deepEqual(markedLine, {
    color: USER_LINE_COLOR,
    lineWidth: 2,
    pointMarkersVisible: true,
    pointMarkersRadius: 2,
  });
  assert.notEqual(markedLine.color, markedLineWithOtherColor.color);
  assert.deepEqual(area, {
    lineColor: USER_LINE_COLOR,
    topColor: "rgba(255, 136, 0, 0.25)",
    bottomColor: "rgba(255, 136, 0, 0.06)",
  });
  assert.notDeepEqual(area, areaWithOtherColor, "changing lineColor must change area series colors");
  assert.notEqual(area.lineColor, "#2962ff");
  assert.notEqual(area.topColor, "rgba(41, 98, 255, 0.25)");
});

test("same signature refreshes baseline but does not call the data writer twice", () => {
  const candlesForBaseRef = { current: [] as Candle[] };
  const dataSigRef = { current: null as string | null };
  const sourceTimeRef = { current: new Map<number, number>() };
  let baselineApplies = 0;
  const writtenRefs: typeof sourceTimeRef[] = [];
  const applyBaseline = () => { baselineApplies += 1; };
  const write = (sourceTime: typeof sourceTimeRef) => { writtenRefs.push(sourceTime); };

  const run = (nextCandles: Candle[]) => runStyleDataEffect({
    candles: nextCandles,
    candlesForBaseRef,
    baselineApply: applyBaseline,
    dataSigRef,
    sourceTimeRef,
    write,
  });

  run(candles);
  const writesAfterFirstPass = writtenRefs.length;
  const baselineAfterFirstPass = baselineApplies;
  assert.equal(writesAfterFirstPass, 1, "first signature must call the writer");

  const sameSignatureCandles = candles.map((candle) => ({ ...candle }));
  run(sameSignatureCandles);

  assert.equal(baselineApplies, baselineAfterFirstPass + 1, "same-signature effect must apply baseline again");
  assert.equal(writtenRefs.length, writesAfterFirstPass, "same signature must skip another writer call");
  assert.equal(
    candlesForBaseRef.current,
    sameSignatureCandles,
    "effect pass must refresh the baseline candle ref even when the signature matches",
  );
});

test("the data writer receives the source-time ref object and may replace its map", () => {
  const candlesForBaseRef = { current: [] as Candle[] };
  const dataSigRef = { current: null as string | null };
  const sourceTimeRef = { current: new Map<number, number>([[1, 10]]) };
  const originalMap = sourceTimeRef.current;
  let receivedRef: typeof sourceTimeRef | null = null;
  const replacement = new Map<number, number>([[2, 20]]);

  runStyleDataEffect({
    candles,
    candlesForBaseRef,
    baselineApply: null,
    dataSigRef,
    sourceTimeRef,
    write: (ref) => {
      receivedRef = ref;
      ref.current = replacement;
    },
  });

  assert.equal(receivedRef, sourceTimeRef, "writer must receive the ref object, not its current map");
  assert.notEqual(sourceTimeRef.current, originalMap, "writer must be able to replace the whole map");
  assert.equal(sourceTimeRef.current, replacement, "replacement must be visible through the runtime ref");
});
