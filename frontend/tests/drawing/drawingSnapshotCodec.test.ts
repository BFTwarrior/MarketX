import assert from "node:assert/strict";
import { test } from "node:test";

import { legacy } from "./legacyDrawingFixture";
import { decodeDrawing } from "../../src/components/chart/drawing/persistence/drawingCodec";

import {
  MAX_DRAWING_DATA_SUB_BARS,
  MAX_DRAWING_DATA_TICKS,
} from "../../src/components/chart/drawing/data/drawingDataSamples";

test("Wave D snapshots and rich content are bounded and sanitized", () => {
  const samples = Array.from({ length: 1005 }, (_, time) => ({ time, open: 1, high: 3, low: 0, close: 2, volume: time === 0 ? -1 : 4 }));
  const table = decodeDrawing({ ...legacy, tool: "table", dataSnapshot: { version: 1, symbol: " TEST ", capturedAt: 10, samples }, content: { kind: "table", cells: Array.from({ length: 25 }, () => Array.from({ length: 15 }, () => "x".repeat(250))) } }).drawing!;
  assert.equal(table.dataSnapshot?.samples.length, 1000);
  assert.equal(table.dataSnapshot?.symbol, "TEST");
  assert.equal(table.content?.kind, "table");
  if (table.content?.kind === "table") { assert.equal(table.content.cells?.length, 20); assert.equal(table.content.cells?.[0].length, 12); assert.equal(table.content.cells?.[0][0].length, 200); }
  const unsafe = decodeDrawing({ ...legacy, tool: "image", content: { kind: "image", sourceUrl: "javascript:alert(1)", alt: " safe " } }).drawing!;
  assert.deepEqual(unsafe.content, { kind: "image", alt: "safe" });
  const social = decodeDrawing({ ...legacy, tool: "socialEmbed", points: [legacy.points[0]], content: { kind: "social", sourceUrl: "https://evil.example/post" } }).drawing!;
  assert.deepEqual(social.content, { kind: "social" });
});

test("volume-profile snapshot detail is sanitized and bounded newest-first", () => {
  const subBars = Array.from(
    { length: MAX_DRAWING_DATA_SUB_BARS + 2 },
    (_, time) => ({ time, open: 1, high: 2, low: 0, close: 1, volume: time }),
  );
  const ticks: Array<{ price: number; volume: number }> = Array.from(
    { length: MAX_DRAWING_DATA_TICKS + 2 },
    (_, price) => ({ price, volume: price === 0 ? -1 : 1 }),
  );
  ticks.push({ price: Number.NaN, volume: 1 });
  const decoded = decodeDrawing({
    ...legacy,
    tool: "fixedVolumeProfile",
    dataSnapshot: {
      version: 1,
      symbol: " TEST ",
      capturedAt: 1,
      tickSize: 0.01,
      samples: [{
        time: 1,
        open: 1,
        high: 2,
        low: 0,
        close: 1,
        volume: 1,
        subBars,
        ticks,
      }],
    },
  }).drawing!;

  const sample = decoded.dataSnapshot!.samples[0];
  assert.equal(decoded.dataSnapshot?.tickSize, 0.01);
  assert.equal(sample.subBars?.length, MAX_DRAWING_DATA_SUB_BARS);
  assert.equal(sample.subBars?.[0].time, 2);
  assert.equal(sample.subBarsComplete, false);
  assert.equal(sample.ticks?.length, MAX_DRAWING_DATA_TICKS);
  assert.equal(sample.ticks?.[0].price, 2);
  assert.equal(sample.ticks?.at(-1)?.price, MAX_DRAWING_DATA_TICKS + 1);
  assert.equal(sample.ticksComplete, false);
});

test("volume-profile settings decode to typed bounded values", () => {
  const decoded = decodeDrawing({
    ...legacy,
    tool: "anchoredVolumeProfile",
    points: [legacy.points[0]],
    volumeProfileRows: 0,
    volumeProfileRowsLayout: "invalid" as never,
    volumeProfileExtendRight: true,
    volumeProfileValueAreaPercent: 250,
    volumeProfileWidthPercent: -1,
    volumeProfilePlacement: "middle",
    volumeProfileVolumeMode: "future",
    volumeProfileShowPointOfControl: false,
  }).drawing!;
  assert.equal(decoded.volumeProfileRows, 1);
  assert.equal(decoded.volumeProfileRowsLayout, "number-of-rows");
  assert.equal(decoded.volumeProfileExtendRight, true);
  assert.equal(decoded.volumeProfileValueAreaPercent, 100);
  assert.equal(decoded.volumeProfileWidthPercent, 1);
  assert.equal(decoded.volumeProfilePlacement, "right");
  assert.equal(decoded.volumeProfileVolumeMode, "up-down");
  assert.equal(decoded.volumeProfileShowPointOfControl, false);
});
