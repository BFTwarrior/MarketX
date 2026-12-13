import { defaultHorzScaleBehavior, type TickMarkWeightValue, type UTCTimestamp } from "lightweight-charts";
import { expect, it } from "vitest";
import { ZonedTimeScale } from "./zonedTimeScale";

const NativeScale = defaultHorzScaleBehavior();

function weights(scale: InstanceType<typeof NativeScale>, dates: string[], split = 0) {
  const points = dates.map((iso) => {
    const originalTime = (Date.parse(iso + "Z") / 1000) as UTCTimestamp;
    return { originalTime, time: scale.convertHorzItemToInternal(originalTime), timeWeight: 0 as TickMarkWeightValue };
  });
  if (split) scale.fillWeightsForPoints(points.slice(0, split), 0);
  scale.fillWeightsForPoints(points, split);
  for (const point of points) expect(scale.key(point.time)).toBe(point.originalTime);
  return points.slice(1).map((point) => point.timeWeight);
}

it("anchors intraday grid marks to local midnight and three-hour boundaries, including appended points", () => {
  const utc = ["2026-12-11T15:45", "2026-12-11T16:00", "2026-12-11T19:00", "2026-12-12T00:00"];
  const local = ["2026-12-11T23:45", "2026-12-12T00:00", "2026-12-12T03:00", "2026-12-12T08:00"];
  const expected = weights(new NativeScale(), local);
  const scale = new ZonedTimeScale("Asia/Shanghai");
  expect(weights(scale, utc)).toEqual(expected);
  expect(weights(scale, utc, 2)).toEqual(expected);
  expect(weights(new ZonedTimeScale("UTC"), utc)).toEqual(weights(new NativeScale(), utc));
});

it("uses the offset at each mark across daylight saving transitions and session gaps", () => {
  const utc = ["2026-03-08T04:45", "2026-03-08T05:00", "2026-03-08T07:00", "2026-03-09T04:00"];
  const local = ["2026-03-07T23:45", "2026-03-08T00:00", "2026-03-08T03:00", "2026-03-09T00:00"];
  expect(weights(new ZonedTimeScale("America/New_York"), utc)).toEqual(weights(new NativeScale(), local));
});

it("reweights existing ticks on zone changes without replacing the chart or editing candles", () => {
  const utc = ["2026-12-11T15:45", "2026-12-11T16:00"];
  const scale = new ZonedTimeScale("UTC");
  const original = weights(scale, utc);
  const marks: number[] = [];
  const parked: unknown[] = [];
  const chart = {
    addSeries: () => ({
      setData(data: { time: number }[]) {
        expect(data).toEqual([{ time: Date.parse(utc[0] + "Z") / 1000 - 1 }]);
        parked.push(...data);
      },
    }),
    removeSeries: () => {
      parked.pop();
      marks.push(...weights(scale, utc));
    },
  };
  scale.setZone("Asia/Shanghai", chart as never);
  scale.setZone("Asia/Shanghai", chart as never);
  expect(marks).toEqual(weights(new NativeScale(), ["2026-12-11T23:45", "2026-12-12T00:00"]));
  scale.setZone("UTC", chart as never);
  expect(marks.slice(1)).toEqual(original);
  expect(parked).toHaveLength(0);
});

it("preserves distinct timestamps during the repeated hour at the end of daylight saving", () => {
  const utc = ["2026-11-01T05:45", "2026-11-01T06:00", "2026-11-01T07:00"];
  // Both 01:00 EST after 01:45 EDT and 02:00 EST are whole hours.
  const scale = new ZonedTimeScale("America/New_York");
  const hour = weights(new NativeScale(), ["2026-11-01T00:45", "2026-11-01T01:00"])[0];
  expect(weights(scale, utc)).toEqual([hour, hour]);
  const hourly = ["2026-11-01T04:00", "2026-11-01T05:00", "2026-11-01T06:00", "2026-11-01T07:00"];
  expect(weights(scale, hourly)).toEqual([hour, hour, hour]);
  expect(weights(scale, hourly, 2)).toEqual([hour, hour, hour]);
});

it("reserves bold time labels for calendar boundaries on intraday views", () => {
  const scale = new ZonedTimeScale("UTC");
  const [hour, day] = weights(scale, ["2026-12-11T02:45", "2026-12-11T03:00", "2026-12-12T00:00"]);
  const mark = (weight: TickMarkWeightValue) => ({ weight, coord: 0, label: "", needAlignCoordinate: false });
  expect(scale.maxTickMarkWeight([mark(hour)])).toBeGreaterThan(hour);
  expect(scale.maxTickMarkWeight([mark(hour), mark(day)])).toBe(day);
});
