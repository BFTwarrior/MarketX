import type {
  ReplayBar,
  ReplaySessionSnapshot,
  ReplayTrackSnapshot,
} from "@/services/api/resources/replayApi";
import type { Candle } from "@/types";

export interface LocalBarReplayTrackInput {
  slot: number;
  symbol: string;
  chartTimeframe: string;
  candles: readonly Candle[];
}

export interface LocalBarReplayInput {
  sessionId: string;
  startTime: number;
  speed: number;
  tracks: readonly LocalBarReplayTrackInput[];
  clockSlot?: number;
  now?: number;
}

interface LocalTrackState {
  id: string;
  slot: number;
  symbol: string;
  chartTimeframe: string;
  intervalSeconds: number;
  source: ReplayBar[];
  initialIndex: number;
  cursor: number;
}

const MAX_TRACKS = 4;

/**
 * Deterministic local Replay over an immutable snapshot of loaded OHLC bars.
 * It intentionally has no tick synthesis, market-data writes, or trade API.
 */
export class LocalBarReplay {
  private readonly id: string;
  private readonly startedAt: string;
  private readonly capturedAt: string;
  private readonly tracks: LocalTrackState[];
  private readonly clockTrack: LocalTrackState;
  private readonly firstPlayablePrimaryIndex: number;
  private readonly lastPlayablePrimaryIndex: number;
  private readonly firstPlayableTime: number;
  private readonly initialCutoff: number;
  private simulatedTime: number;
  private status: ReplaySessionSnapshot["status"] = "paused";
  private speed: number;
  private version = 1;

  constructor(input: LocalBarReplayInput) {
    if (!input.sessionId.startsWith("local-bars:")) {
      throw new Error("Local Replay session ids must start with local-bars:");
    }
    if (!Number.isFinite(input.startTime)) {
      throw new Error("Replay start time is invalid.");
    }
    if (!Number.isFinite(input.speed) || input.speed <= 0 || input.speed > 100) {
      throw new Error("Replay speed must be between 0 and 100.");
    }
    if (input.tracks.length === 0 || input.tracks.length > MAX_TRACKS) {
      throw new Error(`Local OHLC Replay requires between 1 and ${MAX_TRACKS} tracks.`);
    }

    const now = input.now ?? Date.now();
    this.id = input.sessionId;
    this.speed = input.speed;
    this.capturedAt = new Date(now).toISOString();
    this.startedAt = new Date(input.startTime * 1000).toISOString();

    this.tracks = input.tracks.map((track, index) => {
      const timeframe = normalizeTimeframe(track.chartTimeframe);
      const intervalSeconds = timeframeSeconds(timeframe);
      if (track.slot < 0 || track.slot >= MAX_TRACKS || !track.symbol.trim()) {
        throw new Error("Local OHLC Replay track identity is invalid.");
      }
      if (track.candles.length === 0) {
        throw new Error(`No loaded OHLC bars are available for ${track.symbol} ${timeframe}.`);
      }

      const source = track.candles.map((candle, candleIndex) => {
        if (!isValidCandle(candle) || (candleIndex > 0 && candle.time <= track.candles[candleIndex - 1].time)) {
          throw new Error(`Invalid OHLC bar data for ${track.symbol} ${timeframe}.`);
        }
        const endTime = candle.time + intervalSeconds;
        return {
          time: new Date(candle.time * 1000).toISOString(),
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
          volume: candle.volume,
          complete: endTime * 1000 <= now,
        } satisfies ReplayBar;
      });
      return {
        id: `local-track:${index}:${track.slot}`,
        slot: track.slot,
        symbol: track.symbol,
        chartTimeframe: timeframe,
        intervalSeconds,
        source,
        initialIndex: -1,
        cursor: -1,
      };
    });
    const requestedClockSlot = input.clockSlot ?? input.tracks[0].slot;
    const clockTrack = this.tracks.find((track) => track.slot === requestedClockSlot);
    if (!clockTrack) {
      throw new Error(`Local OHLC Replay clock slot ${requestedClockSlot} is not among its tracks.`);
    }
    this.clockTrack = clockTrack;
    const firstSharedCutoff = Math.max(...this.tracks.map((track) =>
      firstCompleteClose(track.source, track.intervalSeconds),
    ));
    const lastSharedCutoff = Math.min(...this.tracks.map((track) =>
      lastCompleteClose(track.source, track.intervalSeconds),
    ));
    this.firstPlayablePrimaryIndex = findFirstCloseAtOrAfter(
      this.clockTrack.source,
      this.clockTrack.intervalSeconds,
      firstSharedCutoff,
    );
    this.lastPlayablePrimaryIndex = findLastCloseAtOrBefore(
      this.clockTrack.source,
      this.clockTrack.intervalSeconds,
      lastSharedCutoff,
    );
    if (this.firstPlayablePrimaryIndex < 0 || this.lastPlayablePrimaryIndex < 0) {
      throw new Error("Local OHLC Replay tracks have no shared complete history.");
    }

    const selectedClockIndex = findBarAtOrBefore(
      input.tracks.find((track) => track.slot === requestedClockSlot)!.candles,
      input.startTime,
    );
    if (selectedClockIndex < 0) {
      throw new Error(`Selected time is outside the loaded history for ${this.clockTrack.symbol} ${this.clockTrack.chartTimeframe}.`);
    }
    const selectedClockBar = this.clockTrack.source[selectedClockIndex];
    if (!selectedClockBar.complete) {
      throw new Error(`Selected ${this.clockTrack.chartTimeframe} clock bar is incomplete in the captured OHLC history.`);
    }
    this.initialCutoff = barCloseTime(selectedClockBar, this.clockTrack.intervalSeconds);
    if (this.initialCutoff < firstSharedCutoff) {
      throw new Error("Selected time is outside the loaded history shared by a Local OHLC Replay track.");
    }
    const initialCursors = this.trackCursorsAt(this.initialCutoff);
    if (initialCursors.some((cursor) => cursor < 0)) {
      throw new Error("Selected time is outside the loaded history shared by a Local OHLC Replay track.");
    }
    this.tracks.forEach((track, index) => {
      track.initialIndex = initialCursors[index];
      track.cursor = initialCursors[index];
    });
    const clockCursor = this.clockTrack.cursor;
    if (this.lastPlayablePrimaryIndex <= clockCursor) {
      throw new Error("Local OHLC Replay tracks have no shared future candle after the selected bar.");
    }
    this.firstPlayableTime = firstSharedCutoff;
    this.simulatedTime = this.initialCutoff;
  }

  snapshot(): ReplaySessionSnapshot {
    const primary = this.clockTrack;
    const endCutoff = barCloseTime(primary.source[this.lastPlayablePrimaryIndex], primary.intervalSeconds);
    return {
      id: this.id,
      status: this.status,
      mode: this.tracks.length === 1 ? "single_chart" : "all_charts",
      generation: 1,
      version: this.version,
      lastEventSeq: this.version - 1,
      speed: this.speed,
      replayIntervalSeconds: primary.intervalSeconds,
      startTime: this.startedAt,
      simulatedTime: new Date(this.simulatedTime * 1000).toISOString(),
      endTime: new Date(endCutoff * 1000).toISOString(),
      tracks: this.tracks.map((track) => this.trackSnapshot(track)),
      createdAt: this.capturedAt,
      updatedAt: this.capturedAt,
    };
  }

  visibleBars(trackId?: string): ReplayBar[] {
    const track = trackId ? this.tracks.find((item) => item.id === trackId) : this.clockTrack;
    if (!track) throw new Error("Local Replay track is unavailable.");
    return track.source.slice(0, track.cursor + 1).map((bar) => ({ ...bar }));
  }

  setPlaying(playing: boolean): void {
    if (playing && this.status === "completed") return;
    this.status = playing ? "playing" : "paused";
    this.touch();
  }

  setSpeed(speed: number): void {
    if (!Number.isFinite(speed) || speed <= 0 || speed > 100) {
      throw new Error("Replay speed must be between 0 and 100.");
    }
    this.speed = speed;
    this.touch();
  }

  setReplayInterval(choice: string): void {
    const timeframe = this.clockTrack.chartTimeframe;
    if (choice === "auto" || (choice === "1m" && timeframe === "1m")) {
      this.touch();
      return;
    }
    throw new Error("Local OHLC Replay advances once per chart candle; tick and second intervals are unavailable.");
  }

  step(count: number): void {
    if (!Number.isInteger(count)) throw new Error("Replay step count must be an integer.");
    const primary = this.clockTrack;
    const nextIndex = Math.max(
      this.firstPlayablePrimaryIndex,
      Math.min(this.lastPlayablePrimaryIndex, primary.cursor + count),
    );
    this.moveToPrimaryIndex(nextIndex);
    this.status = nextIndex === this.lastPlayablePrimaryIndex ? "completed" : "paused";
    this.touch();
  }

  advancePlaybackBar(): void {
    if (this.status !== "playing") return;
    const primary = this.clockTrack;
    const nextIndex = Math.min(this.lastPlayablePrimaryIndex, primary.cursor + 1);
    this.moveToPrimaryIndex(nextIndex);
    if (nextIndex === this.lastPlayablePrimaryIndex) this.status = "completed";
    this.touch();
  }

  seek(time: number): void {
    if (!Number.isFinite(time)) throw new Error("Replay time is invalid.");
    const primary = this.clockTrack;
    const first = this.firstPlayableTime;
    const last = barCloseTime(primary.source[this.lastPlayablePrimaryIndex], primary.intervalSeconds);
    if (time < Math.max(first, this.firstPlayableTime) || time > last) {
      throw new Error(`Selected time is outside the loaded ${primary.chartTimeframe} history.`);
    }
    this.moveToPrimaryIndex(findLastCloseAtOrBefore(primary.source, primary.intervalSeconds, time));
    this.status = "paused";
    this.touch();
  }

  restart(): void {
    for (const track of this.tracks) track.cursor = track.initialIndex;
    this.simulatedTime = this.initialCutoff;
    this.status = "paused";
    this.touch();
  }

  private moveToPrimaryIndex(index: number): void {
    const primary = this.clockTrack;
    const nextTime = barCloseTime(primary.source[index], primary.intervalSeconds);
    const cursors = this.trackCursorsAt(nextTime);
    if (cursors.some((cursor) => cursor < 0)) {
      throw new Error("Selected time is outside the shared loaded history for a Local OHLC Replay track.");
    }
    this.simulatedTime = nextTime;
    this.tracks.forEach((track, trackIndex) => { track.cursor = cursors[trackIndex]; });
  }

  private trackCursorsAt(cutoff: number): number[] {
    return this.tracks.map((track) => findLastCompletedCloseAtOrBefore(
      track.source,
      track.intervalSeconds,
      cutoff,
    ));
  }

  private trackSnapshot(track: LocalTrackState): ReplayTrackSnapshot {
    const first = track.source[0].time;
    const lastBar = track.source.filter((bar) => bar.complete).at(-1);
    if (!lastBar) throw new Error(`No complete OHLC bars are available for ${track.symbol} ${track.chartTimeframe}.`);
    return {
      id: track.id,
      slot: track.slot,
      symbol: track.symbol,
      provider: "binance",
      marketCalendar: "binance:UTC",
      chartTimeframe: track.chartTimeframe,
      cursorSeq: track.cursor,
      visibleThrough: track.source[track.cursor].time,
      dataset: {
        id: `${this.id}:${track.slot}`,
        dataKind: "bars",
        sourceTimeframe: track.chartTimeframe,
        baseIntervalSeconds: track.intervalSeconds,
        firstAvailableTime: first,
        lastAvailableTime: new Date(barCloseTime(lastBar, track.intervalSeconds) * 1000).toISOString(),
        snapshotAt: this.capturedAt,
        rowCount: track.source.length,
        checksumSha256: "",
        status: "ready",
      },
    };
  }

  private touch(): void {
    this.version += 1;
  }
}

export function isLocalBarReplaySession(sessionId: string | null | undefined): boolean {
  return typeof sessionId === "string" && sessionId.startsWith("local-bars:");
}

export function replayBarsByTrack(replay: LocalBarReplay): Record<string, ReplayBar[]> {
  return Object.fromEntries(replay.snapshot().tracks.map((track) => [
    track.id,
    replay.visibleBars(track.id),
  ]));
}

function normalizeTimeframe(value: string): string {
  const normalized = value.trim();
  if (/^\d+M$/.test(normalized)) {
    throw new Error("Monthly OHLC Replay is unavailable; uppercase M cannot be treated as 1-minute data.");
  }
  if (!/^\d+[mhdw]$/i.test(normalized)) {
    throw new Error(`Unsupported local OHLC timeframe: ${value}.`);
  }
  return normalized.toLowerCase();
}

/** Local OHLC mode reveals one real chart candle at each replay cadence tick. */
export function localBarReplayCadenceMs(speed: number): number {
  if (!Number.isFinite(speed) || speed <= 0 || speed > 100) {
    throw new Error("Replay speed must be between 0 and 100.");
  }
  return Math.max(1, 1000 / speed);
}

function timeframeSeconds(timeframe: string): number {
  const match = /^(\d+)([mhdw])$/.exec(timeframe);
  if (!match) throw new Error(`Unsupported local OHLC timeframe: ${timeframe}.`);
  const count = Number(match[1]);
  const multiplier = { m: 60, h: 3600, d: 86400, w: 604800 }[match[2] as "m" | "h" | "d" | "w"];
  return count * multiplier;
}

function isValidCandle(candle: Candle): boolean {
  return Number.isFinite(candle.time) &&
    [candle.open, candle.high, candle.low, candle.close, candle.volume].every(Number.isFinite) &&
    candle.high >= Math.max(candle.open, candle.close) &&
    candle.low <= Math.min(candle.open, candle.close) &&
    candle.volume >= 0;
}

function findBarAtOrBefore(candles: readonly Candle[], time: number): number {
  let low = 0;
  let high = candles.length - 1;
  let result = -1;
  while (low <= high) {
    const middle = (low + high) >>> 1;
    if (candles[middle].time <= time) {
      result = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return result;
}

function barCloseTime(bar: ReplayBar, intervalSeconds: number): number {
  return Date.parse(bar.time) / 1000 + intervalSeconds;
}

function firstCompleteClose(bars: readonly ReplayBar[], intervalSeconds: number): number {
  const first = bars.find((bar) => bar.complete);
  return first ? barCloseTime(first, intervalSeconds) : Number.POSITIVE_INFINITY;
}

function lastCompleteClose(bars: readonly ReplayBar[], intervalSeconds: number): number {
  let last: ReplayBar | undefined;
  for (const bar of bars) if (bar.complete) last = bar;
  return last ? barCloseTime(last, intervalSeconds) : Number.NEGATIVE_INFINITY;
}

function findFirstCloseAtOrAfter(
  bars: readonly ReplayBar[],
  intervalSeconds: number,
  cutoff: number,
): number {
  return bars.findIndex((bar) => bar.complete && barCloseTime(bar, intervalSeconds) >= cutoff);
}

function findLastCloseAtOrBefore(
  bars: readonly ReplayBar[],
  intervalSeconds: number,
  cutoff: number,
): number {
  let result = -1;
  for (let index = 0; index < bars.length; index += 1) {
    if (!bars[index].complete || barCloseTime(bars[index], intervalSeconds) > cutoff) break;
    result = index;
  }
  return result;
}

function findLastCompletedCloseAtOrBefore(
  bars: readonly ReplayBar[],
  intervalSeconds: number,
  cutoff: number,
): number {
  let result = -1;
  for (let index = 0; index < bars.length; index += 1) {
    if (!bars[index].complete || barCloseTime(bars[index], intervalSeconds) > cutoff) break;
    result = index;
  }
  return result;
}
