import type { IChartApi } from "lightweight-charts";

/** Development-only comparison with the actual drawing canvas projection.
 * A pair of fixed drawing prices defines the normal price scale independently
 * of the current-price HTML tag. Read after all native paint subscribers ran.
 */
export function recordChartPaintDrift(chart: IChartApi): void {
  if (process.env.NODE_ENV === "production") return;
  const root = chart.chartElement?.().closest<HTMLElement>('[data-testid="price-chart-root"]');
  const marker = root?.querySelector<HTMLElement>('[data-testid="current-price-marker"]');
  const reference = root?.querySelector<HTMLCanvasElement>('canvas[data-projected-price-reference]');
  if (!root || !marker || !reference) return;
  const side = marker.dataset.priceScalePosition ?? "right";
  if (chart.priceScale(side).options().mode !== 0) return;
  const points = JSON.parse(reference.dataset.projectedPriceReference ?? "[]") as Array<{price: number; y: number | null}>;
  const a = points.find((point) => point.y !== null);
  const b = points.find((point) => point.y !== null && point.price !== a?.price);
  if (!a || !b || a.y === null || b.y === null) return;
  const price = Number(marker.dataset.projectedPrice);
  const y = Number.parseFloat(marker.style.top);
  const expected = a.y + (price - a.price) * (b.y - a.y) / (b.price - a.price);
  if (!Number.isFinite(expected) || !Number.isFinite(y) || expected < 10 || expected > chart.panes()[0].getHeight() - 25) return;
  const drift = Math.abs(y - expected);
  root.dataset.priceTagDriftSamples = String(Number(root.dataset.priceTagDriftSamples ?? 0) + 1);
  root.dataset.priceTagMaxDrift = String(Math.max(Number(root.dataset.priceTagMaxDrift ?? 0), drift));
  root.dataset.priceTagLastDrift = String(drift);
}
