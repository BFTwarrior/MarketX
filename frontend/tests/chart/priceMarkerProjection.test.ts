import assert from "node:assert/strict";
import { test } from "node:test";
import { trackPriceMarkerProjection } from "../../src/components/chart/priceMarkerProjection";

function fixture() {
  let coordinate: number | null = 100;
  let nextId = 0;
  const frames = new Map<number, FrameRequestCallback>();
  const writes: Array<number | null> = [];
  const stop = trackPriceMarkerProjection(
    () => coordinate,
    (value) => writes.push(value),
    (callback) => { frames.set(++nextId, callback); return nextId; },
    (id) => { frames.delete(id); },
  );
  return {
    writes, frames, stop,
    move: (value: number | null) => { coordinate = value; },
    frame: () => {
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach((callback) => callback(0));
    },
  };
}

test("price tag follows scale movement without a quote, React render, or input event", () => {
  const f = fixture();
  assert.deepEqual(f.writes, [100]);
  for (const coordinate of [120, 145, 180, 210]) {
    f.move(coordinate);
    f.frame();
    assert.equal(f.writes.at(-1), coordinate);
    assert.equal(f.frames.size, 1);
  }
  // The renderer may finish its scale update after the final pointer event.
  f.move(215);
  f.frame();
  assert.equal(f.writes.at(-1), 215);
  f.stop();
});

test("stationary price tags do not repeatedly mutate DOM", () => {
  const f = fixture();
  for (let i = 0; i < 100; i++) f.frame();
  assert.deepEqual(f.writes, [100]);
  f.stop();
});

test("unavailable or non-finite coordinates hide the marker and can recover", () => {
  const f = fixture();
  for (const value of [null, NaN, Infinity]) {
    f.move(value);
    f.frame();
  }
  assert.deepEqual(f.writes, [100, null]);
  f.move(0);
  f.frame();
  assert.deepEqual(f.writes, [100, null, 0]);
  f.stop();
});

test("unmount cancels pending work and ignores an already captured callback", () => {
  const f = fixture();
  const pending = [...f.frames.values()][0];
  f.stop();
  f.move(300);
  pending(0);
  assert.equal(f.frames.size, 0);
  assert.deepEqual(f.writes, [100]);
});
