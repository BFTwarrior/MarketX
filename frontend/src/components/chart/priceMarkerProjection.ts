/** Keep an HTML price tag attached to the chart's independently rendered scale. */
export function trackPriceMarkerProjection(
  read: () => number | null,
  write: (coordinate: number | null) => void,
  requestFrame: (callback: FrameRequestCallback) => number,
  cancelFrame: (id: number) => void,
): () => void {
  let active = true;
  let frame = 0;
  let previous: number | null | undefined;
  const update = () => {
    if (!active) return;
    const value = read();
    const coordinate = value !== null && Number.isFinite(value) ? value : null;
    if (coordinate !== previous) {
      write(coordinate);
      previous = coordinate;
    }
    frame = requestFrame(update);
  };
  update();
  return () => {
    active = false;
    cancelFrame(frame);
  };
}
