export interface ReplaySelectionVisibleTimeRange {
  from: number;
  to: number;
}

/**
 * Projects a shared UTC selection between real chart points. This returns only
 * a screen coordinate; it never creates a candle or a timeframe slot.
 */
export function projectReplaySelectionX(
  times: readonly number[],
  coordinates: readonly (number | null)[],
  candidateTime: number,
  visibleRange: ReplaySelectionVisibleTimeRange | null,
  width: number,
): number | null {
  if (
    !Number.isFinite(candidateTime) ||
    !Number.isFinite(width) ||
    width <= 0 ||
    !visibleRange ||
    !Number.isFinite(visibleRange.from) ||
    !Number.isFinite(visibleRange.to) ||
    visibleRange.from > candidateTime ||
    candidateTime > visibleRange.to ||
    times.length !== coordinates.length
  ) return null;

  for (let index = 0; index < times.length; index++) {
    const time = times[index];
    if (time === candidateTime) {
      const x = coordinates[index];
      return x != null && Number.isFinite(x) && x >= 0 && x <= width ? x : null;
    }
    const nextTime = times[index + 1];
    if (time == null || nextTime == null || time > candidateTime || nextTime < candidateTime) continue;
    const left = coordinates[index];
    const right = coordinates[index + 1];
    if (
      !Number.isFinite(time) ||
      !Number.isFinite(nextTime) ||
      nextTime <= time ||
      left == null ||
      right == null ||
      !Number.isFinite(left) ||
      !Number.isFinite(right)
    ) return null;
    const ratio = (candidateTime - time) / (nextTime - time);
    const x = left + (right - left) * ratio;
    return Number.isFinite(x) && x >= 0 && x <= width ? x : null;
  }
  return null;
}
