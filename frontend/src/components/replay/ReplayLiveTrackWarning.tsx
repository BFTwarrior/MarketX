"use client";

import { TriangleAlert } from "lucide-react";
import { useReplayClientProjection } from "@/store/replayClientStore";

/**
 * Tells the user which panes could NOT enter Replay because the backend has no
 * Replay bar at the selected time — those panes keep streaming live data while
 * the rest of the layout is replayed, so silently ignoring them would be
 * misleading.
 *
 * This used to live only inside the bottom dock's Replay tab. The dock no longer
 * owns Replay (TradingView drives it from the top toolbar and the in-chart
 * control bar), so the warning is a shared component rendered wherever the
 * active Replay session is presented.
 */
export function ReplayLiveTrackWarning() {
  const projection = useReplayClientProjection();
  if (projection.unavailableTracks.length === 0) return null;

  return (
    <span
      data-testid="replay-live-track-warning"
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-1 rounded-sm border border-choch/35 bg-choch/10 px-2 py-1 text-2xs text-choch"
      title={projection.unavailableTracks
        .map((track) => `Chart ${track.slot + 1}: ${track.symbol} ${track.chartTimeframe}`)
        .join("\n")}
    >
      <TriangleAlert size={12} aria-hidden="true" />
      {projection.unavailableTracks.map((track) => track.symbol).join(", ")} remain live
    </span>
  );
}
