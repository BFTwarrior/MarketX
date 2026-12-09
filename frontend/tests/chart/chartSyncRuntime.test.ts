import assert from "node:assert/strict";
import test from "node:test";
import type { IChartApi, ISeriesApi } from "lightweight-charts";
import type { ChartSyncOptions } from "../../src/store/replayLayoutStore";
import {
  attachChartSyncRuntime,
  createChartSyncHub,
  isChartSyncEventEnabled,
  logicalRangeAroundAnchor,
  normalizeTimestampRange,
  nearestTimestamp,
} from "../../src/components/chart/chartSyncRuntime";

test("time sync moves the anchor while preserving each target chart's logical span", () => {
  assert.deepEqual(logicalRangeAroundAnchor(400, { from: 12, to: 72 }), {
    from: 370,
    to: 430,
  });
});

test("invalid, empty, and reversed date ranges are ignored", () => {
  assert.equal(normalizeTimestampRange(null), null);
  assert.equal(normalizeTimestampRange({ from: null, to: 10 }), null);
  assert.equal(normalizeTimestampRange({ from: "5", to: 10 }), null);
  assert.equal(normalizeTimestampRange({ from: 5, to: 5 }), null);
  assert.equal(normalizeTimestampRange({ from: 10, to: 5 }), null);
  assert.deepEqual(normalizeTimestampRange({ from: 5, to: 10 }), {
    from: 5,
    to: 10,
  });
});

test("cross-period cursor mapping uses nearest timestamp rather than logical index", () => {
  assert.equal(nearestTimestamp([60, 120, 180, 240], 150), 120);
  assert.equal(nearestTimestamp([], 150), null);
  assert.equal(nearestTimestamp([60, 120], Number.NaN), null);
});

test("each runtime sync channel follows its own positive and negative switch", () => {
  const events = [
    { kind: "crosshair", time: 60, price: 2 } as const,
    { kind: "time", anchor: 60 } as const,
    { kind: "dateRange", from: 60, to: 120 } as const,
  ];
  const options = { crosshair: true, time: false, dateRange: false };
  assert.deepEqual(events.map((event) => isChartSyncEventEnabled(options, event)), [true, false, false]);
  assert.deepEqual(events.map((event) => isChartSyncEventEnabled({
    crosshair: false,
    time: true,
    dateRange: true,
  }, event)), [false, true, true]);
});

test("sync hub excludes the source, applies to visible peers, and suppresses synchronous feedback", () => {
  const hub = createChartSyncHub();
  const received: Array<[number, string]> = [];
  let publishFromPeer: (() => void) | undefined;
  const stopSource = hub.register({
    slot: 0,
    visible: true,
    apply: () => assert.fail("source must never receive its own event"),
  });
  const stopPeer = hub.register({
    slot: 1,
    visible: true,
    apply: (event) => {
      received.push([1, event.kind]);
      publishFromPeer?.();
    },
  });
  publishFromPeer = () => hub.publish(1, { kind: "crosshair", time: 120, price: 1.25 });
  hub.publish(0, { kind: "crosshair", time: 120, price: 1.25 });
  assert.deepEqual(received, [[1, "crosshair"]]);
  stopPeer();
  stopSource();
});

test("sync hub keeps a passive pane registered when its active chart unmounts", () => {
  const hub = createChartSyncHub();
  const received: string[] = [];
  const removeSource = hub.register({ slot: 0, visible: true, apply: () => undefined });
  const removePreview = hub.register({
    slot: 1,
    visible: true,
    apply: (event) => received.push(event.kind),
  });
  const removeActive = hub.register({ slot: 1, visible: true, apply: () => undefined });
  removeActive();
  hub.publish(0, { kind: "time", anchor: 120 });
  assert.deepEqual(received, ["time"]);
  removePreview();
  removeSource();
});

test("chart adapter syncs cursor, clicked time, and date range through chart APIs", () => {
  const source = fakeChart();
  const peer = fakeChart();
  const sourceSeries = { coordinateToPrice: (y: number) => y / 4 } as unknown as ISeriesApi<"Candlestick">;
  const peerSeries = {} as ISeriesApi<"Candlestick">;
  const timestamps = [60, 120, 180, 240];
  const defaults: ChartSyncOptions = {
    symbol: false,
    timeframe: false,
    crosshair: true,
    time: false,
    dateRange: false,
  };
  const removePeer = attachChartSyncRuntime({
    chart: peer.api,
    series: peerSeries,
    container: peer.container as unknown as HTMLElement,
    getTimestamps: () => timestamps,
    slot: 1,
    visible: true,
    interactive: false,
    options: defaults,
  });
  let removeSource = attachChartSyncRuntime({
    chart: source.api,
    series: sourceSeries,
    container: source.container as unknown as HTMLElement,
    getTimestamps: () => timestamps,
    slot: 0,
    visible: true,
    interactive: true,
    options: defaults,
  });

  source.emitCrosshair({ time: 150, point: { y: 8 } });
  assert.deepEqual(peer.crosshairs, [{ price: 2, time: 120, series: peerSeries }]);
  source.emitClick({ time: 180 });
  source.emitRange({ from: 60, to: 240 });
  assert.deepEqual(peer.visibleLogicalRanges, []);
  assert.deepEqual(peer.visibleTimeRanges, []);
  source.container.dispatchEvent(new Event("pointerleave"));
  assert.equal(peer.cleared, 1);

  removeSource();
  removePeer();

  const fullSync: ChartSyncOptions = { ...defaults, time: true, dateRange: true };
  const removeSecondPeer = attachChartSyncRuntime({
    chart: peer.api,
    series: peerSeries,
    container: peer.container as unknown as HTMLElement,
    getTimestamps: () => timestamps,
    slot: 1,
    visible: true,
    interactive: false,
    options: fullSync,
  });
  removeSource = attachChartSyncRuntime({
    chart: source.api,
    series: sourceSeries,
    container: source.container as unknown as HTMLElement,
    getTimestamps: () => timestamps,
    slot: 0,
    visible: true,
    interactive: true,
    options: fullSync,
  });
  source.emitClick({ time: 180 });
  assert.deepEqual(peer.visibleLogicalRanges.at(-1), { from: 30, to: 90 });
  source.emitRange({ from: 120, to: 240 });
  assert.deepEqual(peer.visibleTimeRanges.at(-1), { from: 120, to: 240 });
  removeSource();
  removeSecondPeer();
});

test("delayed adjusted range echoes stay muted until the receiving chart gets user input", async()=>{
  const source=fakeChart();
  const peer=fakeChart();
  const series={coordinateToPrice:(y:number)=>y} as unknown as ISeriesApi<"Candlestick">;
  const options:ChartSyncOptions={symbol:false,timeframe:false,crosshair:true,time:true,dateRange:true};
  const removers=[source,peer].map((chart,slot)=>attachChartSyncRuntime({
    chart:chart.api,series,container:chart.container as unknown as HTMLElement,
    getTimestamps:()=>[60,120,180,240],slot:slot+2,visible:true,interactive:true,options,
  }));
  try {
    source.emitRange({from:60,to:240});
    assert.equal(peer.visibleTimeRanges.length,1);
    await Promise.resolve();
    peer.emitRange({from:61,to:239});
    assert.equal(source.visibleTimeRanges.length,0);
    peer.container.dispatchEvent(new Event("pointerdown"));
    peer.emitRange({from:120,to:240});
    assert.deepEqual(source.visibleTimeRanges,[{from:120,to:240}]);
  } finally { removers.forEach(remove=>remove()); }
});

test("sync listeners use the latest active slot and activation itself publishes nothing", () => {
  const paneA = fakeChart();
  const paneB = fakeChart();
  const series = { coordinateToPrice: (y: number) => y } as unknown as ISeriesApi<"Candlestick">;
  const options: ChartSyncOptions = {
    symbol: false, timeframe: false, crosshair: true, time: true, dateRange: true,
  };
  let activeSlot = 0;
  const cleanups = [paneA, paneB].map((chart, slot) => attachChartSyncRuntime({
    chart: chart.api,
    series,
    container: chart.container as unknown as HTMLElement,
    getTimestamps: () => [60, 120, 180, 240],
    slot,
    visible: true,
    interactive: true,
    isActiveSource: () => activeSlot === slot,
    options,
  }));

  activeSlot = 1;
  assert.deepEqual(paneA.crosshairs, []);
  assert.deepEqual(paneB.crosshairs, []);
  paneA.emitCrosshair({ time: 120, point: { y: 2 } });
  assert.deepEqual(paneB.crosshairs, []);
  paneB.emitCrosshair({ time: 180, point: { y: 3 } });
  assert.deepEqual(paneA.crosshairs, [{ price: 3, time: 180, series }]);
  cleanups.forEach((cleanup) => cleanup());
});

function fakeChart() {
  let crosshairListener: ((param: { time: number; point: { y: number } }) => void) | null = null;
  let clickListener: ((param: { time: number }) => void) | null = null;
  let rangeListener: ((range: { from: number; to: number }) => void) | null = null;
  const container = new EventTarget();
  const crosshairs: Array<{ price: number; time: number; series: ISeriesApi<"Candlestick"> }> = [];
  const visibleLogicalRanges: Array<{ from: number; to: number }> = [];
  const visibleTimeRanges: Array<{ from: number; to: number }> = [];
  let cleared = 0;
  const timeScale = {
    getVisibleLogicalRange: () => ({ from: 10, to: 70 }),
    timeToCoordinate: (time: number) => time,
    coordinateToLogical: (coordinate: number) => coordinate / 3,
    setVisibleLogicalRange: (range: { from: number; to: number }) => visibleLogicalRanges.push(range),
    setVisibleRange: (range: { from: number; to: number }) => visibleTimeRanges.push(range),
    subscribeVisibleTimeRangeChange: (listener: typeof rangeListener) => { rangeListener = listener; },
    unsubscribeVisibleTimeRangeChange: () => { rangeListener = null; },
  };
  const api = {
    timeScale: () => timeScale,
    subscribeCrosshairMove: (listener: typeof crosshairListener) => { crosshairListener = listener; },
    unsubscribeCrosshairMove: () => { crosshairListener = null; },
    subscribeClick: (listener: typeof clickListener) => { clickListener = listener; },
    unsubscribeClick: () => { clickListener = null; },
    setCrosshairPosition: (price: number, time: number, series: ISeriesApi<"Candlestick">) => {
      crosshairs.push({ price, time, series });
    },
    clearCrosshairPosition: () => { cleared += 1; },
  } as unknown as IChartApi;
  return {
    api,
    container,
    crosshairs,
    visibleLogicalRanges,
    visibleTimeRanges,
    get cleared() { return cleared; },
    emitCrosshair: (param: { time: number; point: { y: number } }) => crosshairListener?.(param),
    emitClick: (param: { time: number }) => clickListener?.(param),
    emitRange: (range: { from: number; to: number }) => rangeListener?.(range),
  };
}
