import assert from "node:assert/strict";
import { test } from "node:test";
import type { IChartApi, ISeriesApi, ISeriesPrimitive, SeriesType } from "lightweight-charts";
import { installChartRenderSync, requestChartRender, subscribeChartRender } from "../../src/components/chart/chartRenderSync";

function fixture() {
  let primitive: ISeriesPrimitive | null = null;
  let requested = 0;
  const chart = {} as IChartApi;
  const series = {
    attachPrimitive: (p: ISeriesPrimitive) => {
      primitive = p;
      p.attached?.({ requestUpdate: () => { requested++; } } as Parameters<NonNullable<ISeriesPrimitive["attached"]>>[0]);
    },
    detachPrimitive: (p: ISeriesPrimitive) => { assert.equal(p, primitive); p.detached?.(); primitive = null; },
  } as unknown as ISeriesApi<SeriesType>;
  return {
    chart, series,
    requested: () => requested,
    paint: () => {
      assert.equal(primitive?.priceAxisPaneViews?.()[0]?.zOrder?.(), "normal");
      const renderer = primitive?.priceAxisPaneViews?.()[0]?.renderer();
      assert.ok(renderer, "a real price-axis renderer must drive synchronization");
      renderer.draw({} as Parameters<typeof renderer.draw>[0]);
    },
    primitive: () => primitive,
  };
}

test("price tag and fixed drawing tag sample the same final scale during native paint", () => {
  const f = fixture();
  const stop = installChartRenderSync(f.chart, f.series);
  let scale = 0;
  const samples: number[] = [];
  subscribeChartRender(f.chart, () => samples.push(scale));
  subscribeChartRender(f.chart, () => samples.push(scale));
  for (const value of [120, -240, 560, -15, 0]) {
    scale = value;
    assert.equal(samples.length % 2, 0);
    const length = samples.length;
    f.paint();
    assert.deepEqual(samples.slice(length), [value, value]);
  }
  stop();
});

test("request only invalidates native paint; it never samples an earlier projection", () => {
  const f = fixture();
  const stop = installChartRenderSync(f.chart, f.series);
  let calls = 0;
  subscribeChartRender(f.chart, () => calls++);
  requestChartRender(f.chart);
  assert.equal(f.requested(), 1);
  assert.equal(calls, 0);
  f.paint();
  assert.equal(calls, 1);
  stop();
});

test("unsubscribe and chart teardown prevent trailing movement, and recreation works", () => {
  const f = fixture();
  let calls = 0;
  const unsubscribe = subscribeChartRender(f.chart, () => calls++);
  const stop = installChartRenderSync(f.chart, f.series);
  f.paint();
  unsubscribe();
  f.paint();
  assert.equal(calls, 1);
  const staleRenderer = f.primitive()!.priceAxisPaneViews!()[0].renderer()!;
  stop();
  staleRenderer.draw({} as Parameters<typeof staleRenderer.draw>[0]);
  requestChartRender(f.chart);
  assert.equal(calls, 1);
  assert.equal(f.requested(), 0);
  const stopAgain = installChartRenderSync(f.chart, f.series);
  subscribeChartRender(f.chart, () => calls++);
  f.paint();
  assert.equal(calls, 2);
  stopAgain();
});
