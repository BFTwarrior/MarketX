import type { IChartApi, ISeriesApi, ISeriesPrimitive, SeriesType } from "lightweight-charts";

const subscribers = new WeakMap<IChartApi, Set<() => void>>();
const invalidators = new WeakMap<IChartApi, () => void>();

function listenersFor(chart: IChartApi): Set<() => void> {
  let listeners = subscribers.get(chart);
  if (!listeners) {
    listeners = new Set();
    subscribers.set(chart, listeners);
  }
  return listeners;
}

/** LWC calls this renderer after resolving the price scale, before browser paint.
 * HTML badges and the drawing canvas must sample that exact projection, rather
 * than racing the chart with independent RAF callbacks or a settling timer.
 */
export function installChartRenderSync(chart: IChartApi, series: ISeriesApi<SeriesType>): () => void {
  const listeners = listenersFor(chart);
  let active = true;
  const renderer = { draw: () => {
    if (!active) return;
    for (const listener of [...listeners]) listener();
  } };
  const views = [{ zOrder: () => "normal" as const, renderer: () => renderer }];
  const primitive: ISeriesPrimitive = {
    attached: ({ requestUpdate }) => { invalidators.set(chart, requestUpdate); },
    detached: () => { active = false; invalidators.delete(chart); },
    priceAxisPaneViews: () => views,
  };
  series.attachPrimitive(primitive);
  return () => {
    active = false;
    series.detachPrimitive(primitive);
    listeners.clear();
    subscribers.delete(chart);
  };
}

export function subscribeChartRender(chart: IChartApi, listener: () => void): () => void {
  const listeners = listenersFor(chart);
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function requestChartRender(chart: IChartApi): void {
  invalidators.get(chart)?.();
}
