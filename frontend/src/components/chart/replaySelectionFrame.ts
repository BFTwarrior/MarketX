/** One pending frame; callers may replace the renderer before it is painted. */
export function createReplaySelectionFrame(
  request: (callback: () => void) => number,
  cancel: (id: number) => void,
) {
  let frame: number | null = null;
  let render = () => {};
  return {
    setRenderer(next: () => void) { render = next; },
    schedule() {
      if (frame !== null) return;
      frame = request(() => { frame = null; render(); });
    },
    cancel() {
      if (frame !== null) cancel(frame);
      frame = null;
    },
  };
}
