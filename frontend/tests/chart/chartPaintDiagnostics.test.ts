import assert from "node:assert/strict";
import { test } from "node:test";
import type { IChartApi } from "lightweight-charts";
import { recordChartPaintDrift } from "../../src/components/chart/chartPaintDiagnostics";

test("independent fixed-price reference detects a drifting tag instead of self-validating", () => {
  const marker = { dataset: { projectedPrice: "150", priceScalePosition: "right" }, style: { top: "200px" } };
  const reference = { dataset: { projectedPriceReference: JSON.stringify([{ price: 100, y: 300 }, { price: 200, y: 100 }]) } };
  const root = { dataset: {} as Record<string, string>, querySelector: (selector: string) => selector.includes("current-price-marker") ? marker : reference };
  const chart = { chartElement: () => ({ closest: () => root }), priceScale: () => ({ options: () => ({ mode: 0 }) }), panes: () => [{ getHeight: () => 500 }] } as unknown as IChartApi;
  recordChartPaintDrift(chart);
  assert.equal(Number(root.dataset.priceTagLastDrift), 0);
  marker.style.top = "225px";
  recordChartPaintDrift(chart);
  assert.equal(Number(root.dataset.priceTagLastDrift), 25);
  assert.equal(Number(root.dataset.priceTagMaxDrift), 25);
  marker.style.top = "200px";
  recordChartPaintDrift(chart);
  assert.equal(Number(root.dataset.priceTagLastDrift), 0);
  assert.equal(Number(root.dataset.priceTagMaxDrift), 25);
  assert.equal(Number(root.dataset.priceTagDriftSamples), 3);
});
