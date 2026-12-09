"use client";

import { useEffect, useRef } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { backendSessionAtom } from "@/store/authStore";
import { symbolAtom, timeframeAtom } from "@/store/chartStore";
import {
  activeChartSlotAtom,
  chartLayoutPresetAtom,
  chartPanesAtom,
  replayLayoutModeAtom,
  replayTracksForBackend,
  replayTracksForLayout,
  visibleChartSlots,
} from "@/store/replayLayoutStore";
import { useReplayClientProjection } from "@/store/replayClientStore";
import { isReplayBackendV1Enabled } from "@/services/replay/backendReplayFlag";
import { isLocalBarReplaySession } from "@/services/replay/localBarReplay";
import {
  exitReplaySession,
  runReplayCommand,
  startReplaySession,
} from "@/services/replay/replaySocket";
import { replayTrackIdentity } from "@/services/replay/replayAvailability";
import {
  replayAutoIntervalSeconds,
  replayIntervalChoiceAtom,
} from "./replayUiState";

/** Owns only backend transport lifecycle; it never advances market time. */
export function ReplayClientRuntime(): null {
  const backendSession = useAtomValue(backendSessionAtom);
  const symbol = useAtomValue(symbolAtom);
  const timeframe = useAtomValue(timeframeAtom);
  const layoutPreset = useAtomValue(chartLayoutPresetAtom);
  const replayMode = useAtomValue(replayLayoutModeAtom);
  const panes = useAtomValue(chartPanesAtom);
  const activeSlot = useAtomValue(activeChartSlotAtom);
  const projection = useReplayClientProjection();
  const intervalChoice = useAtomValue(replayIntervalChoiceAtom);
  const setIntervalChoice = useSetAtom(replayIntervalChoiceAtom);
  const replacingRef = useRef(false);
  const normalizingIntervalRef = useRef<string | null>(null);

  useEffect(() => {
    if (isLocalBarReplaySession(projection.snapshot?.id)) return;
    if (backendSession && isReplayBackendV1Enabled()) return;
    // Selection itself is local and may be previewed before authentication.
    // Let the create request report an auth/deployment error in the transport
    // bar; canceling here made the toolbar disappear before users saw why.
    if (!projection.snapshot) return;
    // exitReplaySession clears the local projection synchronously before its
    // server cleanup, so unavailable transport cannot leave the chart frozen.
    void exitReplaySession().catch(() => undefined);
  }, [backendSession, projection.snapshot]);

  useEffect(() => {
    if (isLocalBarReplaySession(projection.snapshot?.id) && intervalChoice !== "auto") {
      setIntervalChoice("auto");
    }
  }, [intervalChoice, projection.snapshot, setIntervalChoice]);

  useEffect(() => {
    // Only normalize back to `auto` while the user has not overridden the
    // interval. Once they pick 1 tick / 1 sec / 1 min from the toolbar, the
    // session must keep that interval — otherwise the choice is undone a frame
    // after it is made.
    if (intervalChoice !== "auto") return;
    const snapshot = projection.snapshot;
    if (!backendSession || !snapshot || snapshot.tracks.length === 0) return;
    const autoInterval = replayAutoIntervalSeconds(snapshot.tracks);
    if (!autoInterval) return;
    if (snapshot.replayIntervalSeconds === autoInterval) {
      normalizingIntervalRef.current = null;
      return;
    }
    const key = `${snapshot.id}:${autoInterval}`;
    if (normalizingIntervalRef.current === key) return;
    normalizingIntervalRef.current = key;
    void runReplayCommand("set_replay_interval", { replayInterval: "auto" })
      .catch(() => undefined)
      .finally(() => {
        if (normalizingIntervalRef.current === key) {
          normalizingIntervalRef.current = null;
        }
      });
  }, [backendSession, projection.snapshot, intervalChoice]);

  useEffect(() => {
    const snapshot = projection.snapshot;
    if (snapshot && isLocalBarReplaySession(snapshot.id)) {
      const visibleSlots = visibleChartSlots(layoutPreset);
      const snapshotOwnerSlot = snapshot.mode === "single_chart"
        ? snapshot.tracks[0]?.slot
        : undefined;
      const replayOwnerSlot = replayMode === "single_chart" &&
          snapshotOwnerSlot !== undefined && visibleSlots.includes(snapshotOwnerSlot)
        ? snapshotOwnerSlot
        : activeSlot;
      const ownerPane = panes.find((pane) => pane.slot === replayOwnerSlot);
      const activeSelection = replayMode === "single_chart" && ownerPane?.initialized
        ? { symbol: ownerPane.symbol, chartTimeframe: ownerPane.timeframe }
        : { symbol, chartTimeframe: timeframe };
      const layoutTracks = replayTracksForLayout(
        replayMode,
        layoutPreset,
        { ...activeSelection, slot: replayOwnerSlot },
        panes,
        replayOwnerSlot,
      );
      const wantedTracks = replayTracksForBackend(replayMode, layoutTracks);
      const configurationMatches = snapshot.mode === replayMode &&
        snapshot.tracks.length === wantedTracks.length &&
        wantedTracks.every((track) => snapshot.tracks.some((active) =>
          replayTrackIdentity(active) === replayTrackIdentity(track),
        ));
      if (!configurationMatches) void exitReplaySession().catch(() => undefined);
      return;
    }
    if (!backendSession || !isReplayBackendV1Enabled() || !snapshot || replacingRef.current) {
      return;
    }
    const visibleSlots = visibleChartSlots(layoutPreset);
    const snapshotOwnerSlot = snapshot.mode === "single_chart"
      ? snapshot.tracks[0]?.slot
      : undefined;
    const replayOwnerSlot = replayMode === "single_chart" &&
        snapshotOwnerSlot !== undefined &&
        visibleSlots.includes(snapshotOwnerSlot)
      ? snapshotOwnerSlot
      : activeSlot;
    const ownerPane = panes.find((pane) => pane.slot === replayOwnerSlot);
    const activeSelection = replayMode === "single_chart" && ownerPane?.initialized
      ? { symbol: ownerPane.symbol, chartTimeframe: ownerPane.timeframe }
      : { symbol, chartTimeframe: timeframe };
    const layoutTracks = replayTracksForLayout(
      replayMode,
      layoutPreset,
      {
        ...activeSelection,
        slot: replayOwnerSlot,
      },
      panes,
      replayOwnerSlot,
    ).map((track) => ({
      ...track,
      required: replayMode === "single_chart" || track.slot === replayOwnerSlot,
    }));
    const wantedTracks = replayTracksForBackend(
      replayMode,
      layoutTracks,
    );
    const activeTracks = new Set(snapshot.tracks.map(replayTrackIdentity));
    const unavailableTracks = new Set(
      projection.unavailableTracks.map(replayTrackIdentity),
    );
    const requiredTrackUnavailable = wantedTracks.some(
      (track) => track.required && unavailableTracks.has(replayTrackIdentity(track)),
    );
    const configurationMatches = snapshot.mode === replayMode &&
      !requiredTrackUnavailable &&
      snapshot.tracks.length + projection.unavailableTracks.length === wantedTracks.length &&
      wantedTracks.every((track) => {
        const identity = replayTrackIdentity(track);
        return activeTracks.has(identity) || unavailableTracks.has(identity);
      });
    if (configurationMatches) return;

    replacingRef.current = true;
    void startReplaySession({
      mode: replayMode,
      start: { kind: "time", time: snapshot.simulatedTime },
      replayInterval: "auto",
      speed: snapshot.speed,
      tracks: wantedTracks,
      trading: {
        enabled: true,
        startingEquity: String(snapshot.trading?.account.startingEquity ?? 10_000),
        baseCurrency: snapshot.trading?.account.baseCurrency ?? "USD",
        commission: { kind: "per_unit", value: "0" },
        barPathModel: "conservative_ohlc",
      },
    }).finally(() => {
      replacingRef.current = false;
    });
  }, [
    backendSession,
    activeSlot,
    layoutPreset,
    panes,
    projection.snapshot,
    projection.unavailableTracks,
    replayMode,
    symbol,
    timeframe,
  ]);

  return null;
}
