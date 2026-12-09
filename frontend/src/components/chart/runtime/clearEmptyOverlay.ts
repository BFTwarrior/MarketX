export interface SeriesDataWriter<T> {
  setData(data: T[]): void;
}

/** Clear an existing overlay when its source candles disappear. */
export function clearOverlayWhenCandlesEmpty<T>(
  series: SeriesDataWriter<T>,
  candleCount: number,
): boolean {
  if (candleCount > 0) return false;
  series.setData([]);
  return true;
}
