import {
  defaultHorzScaleBehavior, LineSeries, type IChartApi, type TickMarkWeightValue, type TimeMark, type UTCTimestamp,
} from "lightweight-charts";

const NativeTimeScale = defaultHorzScaleBehavior();
type ScalePoints = Parameters<InstanceType<typeof NativeTimeScale>["fillWeightsForPoints"]>[0];

function wallClock(zone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: zone, year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23",
  });
  return (seconds: number) => {
    const parts: Record<string, number> = {};
    for (const part of formatter.formatToParts(seconds * 1000)) {
      if (part.type !== "literal") parts[part.type] = Number(part.value);
    }
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) / 1000;
  };
}

/** Choose calendar ticks in the display zone without shifting any series or drawing timestamps. */
export class ZonedTimeScale extends NativeTimeScale {
  private firstTime: number | undefined;
  private localTime: (seconds: number) => number;

  constructor(private zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
    super();
    this.localTime = wallClock(zone);
  }

  setZone(zone: string | undefined, chart: IChartApi) {
    const next = zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (next === this.zone) return;
    this.localTime = wallClock(next);
    this.zone = next;
    if (this.firstTime === undefined) return;

    // 5.2 caches weights up to the first changed timestamp, even after setData.
    // A value-less leading slot invalidates that cache. Remove it synchronously
    // before paint, keeping the mounted chart, its viewport and time lock.
    const anchor = chart.addSeries(LineSeries, { visible: false });
    try {
      anchor.setData([{ time: (this.firstTime - 1) as UTCTimestamp }]);
    } finally {
      chart.removeSeries(anchor);
    }
  }

  override maxTickMarkWeight(marks: TimeMark[]): TickMarkWeightValue {
    // Lightweight Charts 5.2 uses weight 50 for day boundaries. Keep ordinary
    // hours regular even when the visible range fits inside one trading day.
    const dayWeight = 50 as TickMarkWeightValue;
    const strongest = super.maxTickMarkWeight(marks);
    return strongest < dayWeight ? dayWeight : strongest;
  }

  override fillWeightsForPoints(points: ScalePoints, start: number) {
    const firstTime = points[0]?.originalTime;
    this.firstTime = typeof firstTime === "number" ? firstTime : undefined;
    if (this.zone === "UTC" || this.firstTime === undefined || start >= points.length) {
      return super.fillWeightsForPoints(points, start);
    }

    // Only project the changed suffix and the preceding mark for comparison.
    let first = Math.max(0, start - 1);
    let local: ScalePoints[number][] = [];
    let previousClock = -Infinity;
    let previousUtc = 0;
    let from = start - first;
    const flush = () => {
      super.fillWeightsForPoints(local, from);
      for (let i = from; i < local.length; i++) {
        points[first + i].timeWeight = local[i].timeWeight;
      }
    };

    for (let i = first; i < points.length; i++) {
      const point = points[i];
      const utc = Number(this.key(point.time));
      const clock = this.localTime(utc);
      if (clock <= previousClock) {
        // At a fall-back transition, begin another increasing run. Compare
        // the repeated hour to its predecessor using the new UTC offset.
        flush();
        first = i - 1;
        from = 1;
        const previous = (clock - (utc - previousUtc)) as UTCTimestamp;
        local = [{ ...local[local.length - 1], time: this.convertHorzItemToInternal(previous) }];
      }
      const time = this.convertHorzItemToInternal(clock as UTCTimestamp);
      local.push({ time, originalTime: point.originalTime, timeWeight: point.timeWeight });
      previousClock = clock;
      previousUtc = utc;
    }
    flush();
  }
}
