import test from "node:test";
import assert from "node:assert/strict";
import type {
  CustomBarItemData,
  ICustomSeriesPaneRenderer,
  PaneRendererCustomData,
  PriceToCoordinateConverter,
  UTCTimestamp,
} from "lightweight-charts";

type CustomCanvasTarget2D = Parameters<ICustomSeriesPaneRenderer["draw"]>[0];
import type { Candle } from "../../src/types";
import {
  HIGH_LOW_DEFAULTS,
  HighLowSeries,
  resolveHighLowBarWidth,
  toHighLowData,
  type HighLowData,
} from "../../src/components/chart/runtime/customSeries/highLowSeries";
import {
  HLC_AREA_DEFAULTS,
  HlcAreaSeries,
  toHlcAreaData,
  type HlcAreaData,
} from "../../src/components/chart/runtime/customSeries/hlcAreaSeries";
import {
  KagiSeries,
  PointAndFigureSeries,
  RenkoSeries,
  type KagiSeriesData,
  type PointAndFigureSeriesData,
  type RenkoSeriesData,
} from "../../src/components/chart/runtime/customSeries/nonTimePriceSeries";

interface RecordedDrawOp {
  op: "fill" | "stroke" | "fillRect";
  style: string | CanvasGradient | CanvasPattern;
  lineWidth?: number;
  points?: Array<{ cmd: string; x: number; y: number }>;
  rect?: { x: number; y: number; width: number; height: number };
}

function createMockCanvasHarness(dpr = 1): {
  target: CustomCanvasTarget2D;
  ops: RecordedDrawOp[];
} {
  const ops: RecordedDrawOp[] = [];
  let path: Array<{ cmd: string; x: number; y: number }> = [];

  const mockCtx = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    lineJoin: "miter",
    lineCap: "butt",
    save() {},
    restore() {},
    beginPath() {
      path = [];
    },
    moveTo(x: number, y: number) {
      path.push({ cmd: "M", x, y });
    },
    lineTo(x: number, y: number) {
      path.push({ cmd: "L", x, y });
    },
    closePath() {
      path.push({ cmd: "Z", x: Number.NaN, y: Number.NaN });
    },
    fill() {
      ops.push({
        op: "fill",
        style: mockCtx.fillStyle,
        points: [...path],
      });
    },
    stroke() {
      ops.push({
        op: "stroke",
        style: mockCtx.strokeStyle,
        lineWidth: mockCtx.lineWidth,
        points: [...path],
      });
    },
    fillRect(x: number, y: number, width: number, height: number) {
      ops.push({
        op: "fillRect",
        style: mockCtx.fillStyle,
        rect: { x, y, width, height },
      });
    },
  } as unknown as CanvasRenderingContext2D;

  const target = {
    useMediaCoordinateSpace<T>(
      fn: (scope: { context: CanvasRenderingContext2D; mediaSize: { width: number; height: number } }) => T,
    ): T {
      return fn({ context: mockCtx, mediaSize: { width: 800, height: 400 } });
    },
    useBitmapCoordinateSpace<T>(
      fn: (scope: {
        context: CanvasRenderingContext2D;
        mediaSize: { width: number; height: number };
        bitmapSize: { width: number; height: number };
        horizontalPixelRatio: number;
        verticalPixelRatio: number;
      }) => T,
    ): T {
      return fn({
        context: mockCtx,
        mediaSize: { width: 800, height: 400 },
        bitmapSize: { width: 800 * dpr, height: 400 * dpr },
        horizontalPixelRatio: dpr,
        verticalPixelRatio: dpr,
      });
    },
  } as unknown as CustomCanvasTarget2D;

  return { target, ops };
}

function makeBar(
  index: number,
  x: number,
  high: number,
  low: number,
  close: number,
  barColor = "#2962ff",
): CustomBarItemData<UTCTimestamp, HlcAreaData> {
  return {
    x,
    time: index,
    barColor,
    originalData: {
      time: (1700000000 + index * 60) as UTCTimestamp,
      high,
      low,
      close,
    },
  };
}

const linearPriceConverter: PriceToCoordinateConverter = (price: number) =>
  (200 - price) as unknown as ReturnType<PriceToCoordinateConverter>;

function makeNonTimeBar<T extends RenkoSeriesData | KagiSeriesData | PointAndFigureSeriesData>(
  index: number,
  x: number,
  originalData: T,
): CustomBarItemData<UTCTimestamp, T> {
  return {
    x,
    time: index as UTCTimestamp,
    barColor: "#2962ff",
    originalData,
  };
}

test("Renko draws only the direction-specific wick and fills the brick body", () => {
  const series = new RenkoSeries();
  const data: PaneRendererCustomData<UTCTimestamp, RenkoSeriesData> = {
    bars: [makeNonTimeBar(0, 20, {
      time: 1700000000 as UTCTimestamp,
      open: 10,
      high: 13,
      low: 7,
      close: 12,
      direction: 1,
    })],
    barSpacing: 8,
    conflationFactor: 1,
    visibleRange: { from: 0, to: 1 } as unknown as PaneRendererCustomData<UTCTimestamp, RenkoSeriesData>["visibleRange"],
  };
  series.update(data, series.defaultOptions());
  const { target, ops } = createMockCanvasHarness();
  series.renderer().draw(target, linearPriceConverter, false);

  const wick = ops.find((op) => op.op === "stroke");
  assert.deepEqual(wick?.points, [
    { cmd: "M", x: 20, y: 190 },
    { cmd: "L", x: 20, y: 193 },
  ]);
  assert.equal(ops.filter((op) => op.op === "fillRect").length, 1);
});

test("non-time custom series expose usable price values and reject incomplete rows", () => {
  const renko = new RenkoSeries();
  assert.deepEqual(renko.priceValueBuilder({ time: 1 as UTCTimestamp, open: 10, high: 12, low: 8, close: 11, direction: 1 }), [12, 8, 11]);
  assert.equal(renko.isWhitespace({ time: 1 as UTCTimestamp }), true);

  const kagi = new KagiSeries();
  assert.deepEqual(kagi.priceValueBuilder({ time: 1 as UTCTimestamp, price: 12, direction: 1, yang: true }), [12]);
  assert.equal(kagi.isWhitespace({ time: 1 as UTCTimestamp }), true);

  const pointAndFigure = new PointAndFigureSeries();
  assert.deepEqual(pointAndFigure.priceValueBuilder({ time: 1 as UTCTimestamp, lowBox: 10, highBox: 20, boxSize: 10, mark: "X", direction: 1 }), [20, 10, 15]);
  assert.equal(pointAndFigure.isWhitespace({ time: 1 as UTCTimestamp }), true);
});

test("toHlcAreaData and toHighLowData project Candle to HLC custom bar format", () => {
  const candle: Candle = {
    time: 1700000060,
    open: 100,
    high: 108.5,
    low: 97.25,
    close: 104.75,
    volume: 1200,
  };

  assert.deepEqual(toHlcAreaData(candle), {
    time: 1700000060,
    high: 108.5,
    low: 97.25,
    close: 104.75,
  });
  assert.deepEqual(toHighLowData(candle), {
    time: 1700000060,
    high: 108.5,
    low: 97.25,
    close: 104.75,
  });
});

test("HlcAreaSeries and HighLowSeries expose TradingView defaults, priceValueBuilder, and whitespace guards", () => {
  const hlcSeries = new HlcAreaSeries();
  const hlSeries = new HighLowSeries();

  const hlcDefaultsA = hlcSeries.defaultOptions();
  const hlcDefaultsB = hlcSeries.defaultOptions();
  assert.notEqual(hlcDefaultsA, hlcDefaultsB);
  assert.equal(hlcDefaultsA.highLineColor, "#00bcd4");
  assert.equal(hlcDefaultsA.closeLineColor, "#2962ff");
  assert.equal(hlcDefaultsA.lowLineColor, "#e91e63");
  assert.equal(hlcDefaultsA.areaTopFillColor, "rgba(0, 188, 212, 0.25)");
  assert.equal(hlcDefaultsA.areaBottomFillColor, "rgba(233, 30, 99, 0.25)");
  assert.equal(hlcDefaultsA.highLineWidth, 2);
  assert.equal(hlcDefaultsA.lowLineWidth, 2);
  assert.equal(hlcDefaultsA.closeLineWidth, 2);

  const hlDefaults = hlSeries.defaultOptions();
  assert.equal(hlDefaults.color, "#2962ff");

  const sample: HighLowData = {
    time: 1700000000 as UTCTimestamp,
    high: 112,
    low: 98,
    close: 106,
  };
  assert.deepEqual(hlcSeries.priceValueBuilder(sample), [112, 98, 106]);
  assert.deepEqual(hlSeries.priceValueBuilder(sample), [112, 98, 106]);

  assert.equal(hlcSeries.isWhitespace(sample), false);
  assert.equal(hlSeries.isWhitespace({ time: 1700000000 as UTCTimestamp }), true);
  assert.equal(
    hlSeries.isWhitespace({
      time: 1700000000 as UTCTimestamp,
      high: Number.NaN,
      low: 98,
      close: 100,
    }),
    true,
  );
  assert.equal(hlSeries.isWhitespace(sample), false);
  assert.equal(hlSeries.isWhitespace({ time: 1700000000 as UTCTimestamp }), true);
});

test("HlcAreaSeries renders top/bottom bands before high, low, and close polylines in TradingView order", () => {
  const series = new HlcAreaSeries();
  const data: PaneRendererCustomData<UTCTimestamp, HlcAreaData> = {
    bars: [
      makeBar(0, 10, 110, 90, 102),
      makeBar(1, 20, 115, 95, 108),
      makeBar(2, 30, 112, 92, 104),
    ],
    barSpacing: 10,
    conflationFactor: 1,
    visibleRange: { from: 0, to: 3 } as unknown as PaneRendererCustomData<UTCTimestamp, HlcAreaData>["visibleRange"],
  };

  series.update(data, HLC_AREA_DEFAULTS);
  const { target, ops } = createMockCanvasHarness();
  series.renderer().draw(target, linearPriceConverter, false);

  assert.equal(ops.length, 5);
  assert.deepEqual(
    ops.map((op) => ({ op: op.op, style: op.style, lineWidth: op.lineWidth })),
    [
      { op: "fill", style: "rgba(0, 188, 212, 0.25)", lineWidth: undefined },
      { op: "fill", style: "rgba(233, 30, 99, 0.25)", lineWidth: undefined },
      { op: "stroke", style: "#00bcd4", lineWidth: 2 },
      { op: "stroke", style: "#e91e63", lineWidth: 2 },
      { op: "stroke", style: "#2962ff", lineWidth: 2 },
    ],
  );

  // Verify top polygon follows high forward (10,90 -> 20,85 -> 30,88) then close backward (30,96 -> 20,92 -> 10,98)
  assert.deepEqual(ops[0].points?.slice(0, 6), [
    { cmd: "M", x: 10, y: 90 },
    { cmd: "L", x: 20, y: 85 },
    { cmd: "L", x: 30, y: 88 },
    { cmd: "L", x: 30, y: 96 },
    { cmd: "L", x: 20, y: 92 },
    { cmd: "L", x: 10, y: 98 },
  ]);
});

test("HlcAreaSeries handles single-point datasets, null coordinate gaps, and empty/null visible ranges", () => {
  const series = new HlcAreaSeries();

  // Single visible bar draws band rects + horizontal H/L/C ticks
  series.update(
    {
      bars: [makeBar(0, 40, 120, 100, 110)],
      barSpacing: 6,
      conflationFactor: 1,
      visibleRange: { from: 0, to: 1 } as unknown as PaneRendererCustomData<UTCTimestamp, HlcAreaData>["visibleRange"],
    },
    HLC_AREA_DEFAULTS,
  );
  const single = createMockCanvasHarness();
  series.renderer().draw(single.target, linearPriceConverter, false);
  assert.equal(single.ops.filter((op) => op.op === "fillRect").length, 2);
  assert.equal(single.ops.filter((op) => op.op === "stroke").length, 3);

  // Gap where middle bar priceConverter returns null splits into two isolated single-bar runs without throwing
  const partialConverter: PriceToCoordinateConverter = (price: number) =>
    (price > 150 ? null : 200 - price) as unknown as ReturnType<PriceToCoordinateConverter>;
  series.update(
    {
      bars: [
        makeBar(0, 10, 110, 90, 100),
        makeBar(1, 20, 180, 95, 105),
        makeBar(2, 30, 115, 92, 104),
      ],
      barSpacing: 8,
      conflationFactor: 1,
      visibleRange: { from: 0, to: 3 } as unknown as PaneRendererCustomData<UTCTimestamp, HlcAreaData>["visibleRange"],
    },
    HLC_AREA_DEFAULTS,
  );
  const gapped = createMockCanvasHarness();
  series.renderer().draw(gapped.target, partialConverter, false);
  assert.equal(gapped.ops.filter((op) => op.op === "stroke").length, 6);

  // Empty visibleRange returns immediately with zero draw ops
  series.update(
    {
      bars: [makeBar(0, 10, 110, 90, 100)],
      barSpacing: 6,
      conflationFactor: 1,
      visibleRange: null,
    },
    HLC_AREA_DEFAULTS,
  );
  const empty = createMockCanvasHarness();
  series.renderer().draw(empty.target, linearPriceConverter, false);
  assert.equal(empty.ops.length, 0);
});

test("resolveHighLowBarWidth matches TradingView 5px width at 6px spacing and clamps small values", () => {
  assert.equal(resolveHighLowBarWidth(6), 5);
  assert.equal(resolveHighLowBarWidth(10), 8);
  assert.equal(resolveHighLowBarWidth(1), 1);
  assert.equal(resolveHighLowBarWidth(0), 1);
  assert.equal(resolveHighLowBarWidth(Number.NaN), 1);
});

test("HighLowSeries draws solid #2962ff high-to-low vertical bars, supports min 1px height, HiDPI scaling, and clipping", () => {
  const series = new HighLowSeries();
  series.update(
    {
      bars: [
        makeBar(0, 10, 120, 100, 115, ""), // clipped out when visibleRange starts at 2 (with 1 bar padding -> index 1..3)
        makeBar(1, 16, 118, 104, 110, ""), // included as context bar, falls back to options.color (#2962ff)
        makeBar(2, 22, 115, 115, 115, "#2962ff"), // flat bar -> min 1px height
        makeBar(3, 28, 112, 96, 100, "#1e88e5"), // explicit barColor override
        makeBar(4, 34, 130, 90, 110, "#2962ff"), // clipped out beyond visibleRange.to + 1
      ],
      barSpacing: 6,
      conflationFactor: 1,
      visibleRange: { from: 2, to: 3 } as unknown as PaneRendererCustomData<UTCTimestamp, HighLowData>["visibleRange"],
    },
    HIGH_LOW_DEFAULTS,
  );

  const std = createMockCanvasHarness(1);
  series.renderer().draw(std.target, linearPriceConverter, false);
  assert.equal(std.ops.length, 3);
  assert.deepEqual(std.ops[0], {
    op: "fillRect",
    style: "#2962ff",
    rect: { x: 14, y: 82, width: 5, height: 14 },
  });
  assert.deepEqual(std.ops[1], {
    op: "fillRect",
    style: "#2962ff",
    rect: { x: 20, y: 85, width: 5, height: 1 },
  });
  assert.deepEqual(std.ops[2], {
    op: "fillRect",
    style: "#1e88e5",
    rect: { x: 26, y: 88, width: 5, height: 16 },
  });

  // HiDPI dpr = 2 scales coordinates and bar width cleanly
  const hidpi = createMockCanvasHarness(2);
  series.renderer().draw(hidpi.target, linearPriceConverter, false);
  assert.deepEqual(hidpi.ops[0].rect, {
    x: 27, // round(16 * 2) - floor(10 / 2) = 32 - 5 = 27
    y: 164,
    width: 10,
    height: 28,
  });
});
