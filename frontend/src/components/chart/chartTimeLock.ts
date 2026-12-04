import type { IChartApi, UTCTimestamp } from "lightweight-charts";

/** Keep the locked time in chart coordinates while leaving horizontal motion untouched. */
export function installChartTimeLock(
  chart: IChartApi,
  time: number,
  leftAxisWidth: () => number,
  onPosition: (x: number | null) => void,
): { update: () => void; dispose: () => void } {
  if (!Number.isFinite(time)) throw new RangeError("Locked candle time must be finite");
  const scale = chart.timeScale();
  const update = () => {
    const x = scale.timeToCoordinate(time as UTCTimestamp);
    onPosition(x === null ? null : x + leftAxisWidth());
  };
  chart.applyOptions({ crosshair: { vertLine: { visible: false, labelVisible: false } } });
  scale.subscribeVisibleLogicalRangeChange(update);
  update();
  return { update, dispose: () => scale.unsubscribeVisibleLogicalRangeChange(update) };
}
