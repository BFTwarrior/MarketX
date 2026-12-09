/**
 * Replay bar-switch resistance.
 *
 * The Replay line must not flicker between neighbouring bars while the pointer
 * drifts. It holds the bar it is already on and only snaps to the next one once
 * the pointer clears that bar's midpoint by a small margin, which keeps the
 * sideways movement deliberate instead of slippery. A decisive move still jumps
 * straight to the nearest bar.
 */
export const REPLAY_BAR_SWITCH_RESISTANCE_RATIO = 0.15;
export const REPLAY_BAR_SWITCH_RESISTANCE_MIN_PX = 2;

export interface ReplayBarResistanceInput {
  /** Pointer position inside the chart, in CSS pixels. */
  pointerX: number;
  /** Projected x of the bar the line is currently on. */
  currentX: number;
  /** Projected x of the neighbouring bar toward the pointer, when projected. */
  neighbourX: number | null;
  /** Index the pointer is nearest to. */
  targetIndex: number;
  /** Index the line is currently on. */
  currentIndex: number;
}

/** Returns the index the Replay line should sit on for this pointer position. */
export function resistedReplayBarIndex(input: ReplayBarResistanceInput): number {
  const { pointerX, currentX, neighbourX, targetIndex, currentIndex } = input;
  if (targetIndex === currentIndex || neighbourX == null) return targetIndex;
  const spacing = Math.abs(neighbourX - currentX);
  if (!Number.isFinite(spacing) || spacing <= 0) return targetIndex;
  const resistance = Math.max(
    spacing * REPLAY_BAR_SWITCH_RESISTANCE_RATIO,
    REPLAY_BAR_SWITCH_RESISTANCE_MIN_PX,
  );
  return Math.abs(pointerX - currentX) >= spacing / 2 + resistance
    ? targetIndex
    : currentIndex;
}
