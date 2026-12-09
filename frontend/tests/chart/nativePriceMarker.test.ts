import assert from "node:assert/strict";
import { test } from "node:test";
import type { SeriesAttachedParameter } from "lightweight-charts";
import { NativePriceMarker, type NativePriceMarkerSource, type NativePriceMarkerRenderer } from "../../src/components/chart/nativePriceMarker";

function fixture() {
  let source: NativePriceMarkerSource | null = {
    price: 150, priceText: "150.00", color: "#f23645", countdown: "00:42", symbolText: null,
    symbolBackground: "#fff", symbolColor: "#111",
  };
  let offset = 500;
  let projection: number | null | undefined;
  let requests = 0;
  const texts: Array<{text: string; y: number}> = [];
  const paints: Array<number | null> = [];
  const ctx = {
    save() {}, restore() {}, beginPath() {}, roundRect() {}, fill() {}, fillRect() {},
    fillText: (text: string, _x: number, y: number) => texts.push({ text, y }),
  } as unknown as CanvasRenderingContext2D;
  const primitive = new NativePriceMarker(
    () => source, (price) => projection === undefined ? offset - price : projection,
    (_value, y) => paints.push(y),
  );
  primitive.attached({ requestUpdate: () => { requests++; } } as SeriesAttachedParameter);
  return {
    primitive, texts, paints,
    requests: () => requests,
    source: (value: NativePriceMarkerSource | null) => { source = value; },
    offset: (value: number) => { offset = value; },
    project: (value: number | null | undefined) => { projection = value; },
    paint: () => {
      const view = primitive.priceAxisPaneViews()[0];
      assert.equal(view.zOrder?.(), "top");
      view.renderer()!.draw({ useMediaCoordinateSpace: (draw: (scope: unknown) => void) => draw({ context: ctx, mediaSize: {width: 78, height: 800} }) } as unknown as Parameters<NativePriceMarkerRenderer["draw"]>[0]);
    },
  };
}

test("fixed-price tool and native current price keep their exact price-space distance on rapid reversals", () => {
  const f = fixture();
  for (const offset of [500, 200, 700, 180, 650, 400]) {
    f.offset(offset);
    f.paint();
    const priceText = f.texts.at(-2)!;
    assert.equal(priceText.text, "150.00");
    assert.equal(priceText.y, offset - 150);
    const fixedToolPriceY = offset - 170;
    assert.equal(priceText.y - fixedToolPriceY, 20);
  }
  // Holding still schedules no catch-up or inertial repaint.
  assert.equal(f.requests(), 0);
});

test("native paint reads the latest rendered candle without waiting for a React publication", () => {
  const f = fixture();
  f.paint();
  f.source({price: 165, priceText: "165.00", color: "green", countdown: "00:41", symbolText: null, symbolColor: "#111", symbolBackground: "#fff"});
  f.paint();
  assert.deepEqual(f.texts.at(-2), {text: "165.00", y: 335});
  assert.deepEqual(f.texts.at(-1), {text: "00:41", y: 351});
});

test("offscreen price anchors hide instead of sticking to the top or bottom", () => {
  const f = fixture();
  for (const offset of [149, 951]) {
    f.offset(offset);
    f.paint();
    assert.equal(f.paints.at(-1), null);
    assert.equal(f.texts.length, 0);
  }
  f.offset(151);
  f.paint();
  assert.deepEqual(f.texts.at(-2), {text: "150.00", y: 1});
});

test("name and countdown layout keep the price row anchored to its price coordinate", () => {
  const f = fixture();
  f.source({price:150, priceText:"150.00", color:"red", countdown:null, symbolText:"BTCUSDT", symbolColor:"black", symbolBackground:"white"});
  f.paint();
  assert.deepEqual(f.texts, [{text:"BTCUSDT",y:335},{text:"150.00",y:350}]);
});

test("unallocated or invalid scale coordinates do not draw at a guessed fallback position", () => {
  const f = fixture();
  for (const coordinate of [null, NaN, Infinity]) {
    f.project(coordinate);
    f.paint();
    assert.equal(f.paints.at(-1), null);
  }
  assert.equal(f.texts.length, 0);
  f.project(undefined);
  f.paint();
  assert.equal(f.texts.at(-2)?.y, 350);
});

test("detach disables late paints and refresh requests; missing or invalid data paints no tag", () => {
  const f = fixture();
  f.source(null);
  f.paint();
  assert.equal(f.paints.at(-1), null);
  f.source({price:NaN,priceText:"—",color:"red",countdown:null,symbolText:null,symbolColor:"black",symbolBackground:"white"});
  f.paint();
  assert.equal(f.texts.length, 0);
  f.primitive.refresh();
  assert.equal(f.requests(), 1);
  f.primitive.detached();
  f.primitive.refresh();
  f.paint();
  assert.equal(f.requests(), 1);
  assert.equal(f.texts.length, 0);
});
