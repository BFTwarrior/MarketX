import assert from "node:assert/strict";
import test from "node:test";
import {
  LocalBarReplay,
  localBarReplayCadenceMs,
  type LocalBarReplayInput,
} from "../../src/services/replay/localBarReplay";
import type { Candle } from "../../src/types";

function createReplay(input: LocalBarReplayInput): LocalBarReplay {
  return new LocalBarReplay({ ...input, now: input.now ?? 2_000_000_000_000 });
}

function candles(count = 4): Candle[] {
  return Array.from({ length: count }, (_, index) => ({
    time: 1_800_000_000 + index * 60,
    open: 100 + index,
    high: 102 + index,
    low: 99 + index,
    close: 101 + index,
    volume: 10 + index,
  }));
}

test("local bar replay reveals only through the selected candle and steps one bar", () => {
  const replay = createReplay({
    sessionId: "local-bars:one",
    startTime: 1_800_000_060,
    speed: 1,
    tracks: [{
      slot: 0,
      symbol: "BINANCE:BTCUSDT",
      chartTimeframe: "1m",
      candles: candles(),
    }],
  });

  assert.equal(replay.snapshot().tracks[0].cursorSeq, 1);
  assert.deepEqual(replay.visibleBars().map((bar) => Date.parse(bar.time) / 1000), [
    1_800_000_000,
    1_800_000_060,
  ]);

  replay.step(1);
  assert.equal(replay.snapshot().tracks[0].cursorSeq, 2);
  assert.equal(replay.visibleBars().length, 3);
});

test("local OHLC playback cadence follows replay speed rather than chart timeframe", () => {
  assert.equal(localBarReplayCadenceMs(1), 1_000);
  assert.equal(localBarReplayCadenceMs(2), 500);
  assert.equal(localBarReplayCadenceMs(4), 250);
});

test("local bar replay clamps at both ends and completes at the final source bar", () => {
  const replay = createReplay({
    sessionId: "local-bars:ends",
    startTime: 1_800_000_000,
    speed: 1,
    tracks: [{
      slot: 0,
      symbol: "BINANCE:BTCUSDT",
      chartTimeframe: "1m",
      candles: candles(3),
    }],
  });

  replay.step(-20);
  assert.equal(replay.snapshot().tracks[0].cursorSeq, 0);
  replay.step(20);
  assert.equal(replay.snapshot().tracks[0].cursorSeq, 2);
  assert.equal(replay.snapshot().status, "completed");
  replay.setPlaying(true);
  assert.equal(replay.snapshot().status, "completed");
});

test("local bar replay supports play, pause, speed, seek, and restart without making candles", () => {
  const replay = createReplay({
    sessionId: "local-bars:controls",
    startTime: 1_800_000_000,
    speed: 1,
    tracks: [{
      slot: 0,
      symbol: "BINANCE:BTCUSDT",
      chartTimeframe: "5m",
      candles: candles(5).map((bar, index) => ({ ...bar, time: 1_800_000_000 + index * 300 })),
    }],
  });

  replay.setPlaying(true);
  assert.equal(replay.snapshot().status, "playing");
  replay.setPlaying(false);
  assert.equal(replay.snapshot().status, "paused");
  replay.setSpeed(4);
  assert.equal(replay.snapshot().speed, 4);
  assert.throws(() => replay.setReplayInterval("ticks"), /once per chart candle/i);
  assert.throws(() => replay.setReplayInterval("1s"), /once per chart candle/i);
  replay.seek(1_800_000_900);
  assert.equal(replay.snapshot().tracks[0].cursorSeq, 2);
  assert.equal(Date.parse(replay.snapshot().simulatedTime) / 1000, 1_800_000_900);
  assert.equal(replay.visibleBars().length, 3);
  replay.restart();
  assert.equal(replay.snapshot().tracks[0].cursorSeq, 0);
  assert.equal(replay.snapshot().status, "paused");
});

test("same-source charts share a cursor and keep a fixed OHLC input snapshot", () => {
  const source = candles(4);
  const replay = createReplay({
    sessionId: "local-bars:multi",
    startTime: 1_800_000_060,
    speed: 1,
    tracks: [
      { slot: 0, symbol: "BINANCE:BTCUSDT", chartTimeframe: "1m", candles: source },
      {
        slot: 1,
        symbol: "BINANCE:ETHUSDT",
        chartTimeframe: "1m",
        candles: source.map((bar) => ({ ...bar, close: bar.close * 2, high: bar.high * 2 })),
      },
    ],
  });

  source[1].close = 999;
  replay.step(1);
  const snapshot = replay.snapshot();
  assert.equal(snapshot.mode, "all_charts");
  assert.deepEqual(snapshot.tracks.map((track) => track.cursorSeq), [2, 2]);
  assert.equal(replay.visibleBars()[1].close, 102);
});

test("multi-chart playback stops at the last candle available on every track", () => {
  const primary = candles(5);
  const secondary = candles(3).map((bar) => ({ ...bar, close: bar.close * 2, high: bar.high * 2 }));
  const replay = createReplay({
    sessionId: "local-bars:overlap",
    startTime: 1_800_000_000,
    speed: 1,
    tracks: [
      { slot: 0, symbol: "BINANCE:BTCUSDT", chartTimeframe: "1m", candles: primary },
      { slot: 1, symbol: "BINANCE:ETHUSDT", chartTimeframe: "1m", candles: secondary },
    ],
  });

  replay.step(99);
  assert.deepEqual(replay.snapshot().tracks.map((track) => track.cursorSeq), [2, 2]);
  assert.equal(replay.snapshot().status, "completed");
  assert.equal(Date.parse(replay.snapshot().endTime ?? "") / 1000, 1_800_000_180);
});

test("multi-chart playback rejects a start outside one track's loaded history", () => {
  assert.throws(() => createReplay({
    sessionId: "local-bars:no-overlap-start",
    startTime: 1_800_000_000,
    speed: 1,
    tracks: [
      { slot: 0, symbol: "BINANCE:BTCUSDT", chartTimeframe: "1m", candles: candles(5) },
      {
        slot: 1,
        symbol: "BINANCE:ETHUSDT",
        chartTimeframe: "1m",
        candles: candles(3).map((bar) => ({ ...bar, time: bar.time + 60 })),
      },
    ],
  }), /outside the loaded history/i);
});

test("multi-chart backward steps stop at the first shared candle", () => {
  const replay = createReplay({
    sessionId: "local-bars:shared-start",
    startTime: 1_800_000_120,
    speed: 1,
    tracks: [
      { slot: 0, symbol: "BINANCE:BTCUSDT", chartTimeframe: "1m", candles: candles(5) },
      {
        slot: 1,
        symbol: "BINANCE:ETHUSDT",
        chartTimeframe: "1m",
        candles: candles(3).map((bar) => ({ ...bar, time: bar.time + 120 })),
      },
    ],
  });

  replay.step(-20);
  assert.deepEqual(replay.snapshot().tracks.map((track) => track.cursorSeq), [2, 0]);
});

test("local bar replay rejects malformed, empty, and out-of-range source data", () => {
  const options = {
    sessionId: "local-bars:invalid",
    startTime: 1_800_000_000,
    speed: 1,
    tracks: [{
      slot: 0,
      symbol: "BINANCE:BTCUSDT",
      chartTimeframe: "1m",
      candles: candles(),
    }],
  };

  assert.throws(() => createReplay({ ...options, tracks: [{ ...options.tracks[0], candles: [] }] }), /no loaded OHLC bars/i);
  assert.throws(() => createReplay({ ...options, startTime: 1_799_999_940 }), /outside the loaded history/i);
  assert.throws(() => createReplay({
    ...options,
    tracks: [{
      ...options.tracks[0],
      candles: [{ ...candles()[0], high: Number.NaN }, ...candles().slice(1)],
    }],
  }), /invalid OHLC bar/i);
  assert.throws(() => createReplay({
    ...options,
    tracks: [{ ...options.tracks[0], chartTimeframe: "1M" }],
  }), /month|unsupported local OHLC timeframe/i);
});

const utcBase = 1_800_000_000;

function timeframeCandles(interval: number, from: number, through: number): Candle[] {
  const result: Candle[] = [];
  for (let time = from; time <= through; time += interval) {
    const index = (time - utcBase) / interval;
    result.push({
      time,
      open: 100 + index,
      high: 102 + index,
      low: 99 + index,
      close: 101 + index,
      volume: 10 + index,
    });
  }
  return result;
}

test("mixed 1m to 5m replay reveals only bars closed by the UTC clock cutoff", () => {
  const replay = createReplay({
    sessionId: "local-bars:mixed-1m-clock",
    startTime: utcBase + 1_200,
    speed: 1,
    now: (utcBase + 4_000) * 1000,
    clockSlot: 0,
    tracks: [
      { slot: 0, symbol: "BINANCE:BTCUSDT", chartTimeframe: "1m", candles: timeframeCandles(60, utcBase, utcBase + 2_100) },
      { slot: 1, symbol: "BINANCE:ETHUSDT", chartTimeframe: "5m", candles: timeframeCandles(300, utcBase, utcBase + 2_100) },
    ],
  });

  assert.equal(Date.parse(replay.snapshot().simulatedTime) / 1000, utcBase + 1_260);
  assert.equal(Date.parse(replay.visibleBars(replay.snapshot().tracks[0].id).at(-1)!.time) / 1000, utcBase + 1_200);
  assert.equal(Date.parse(replay.visibleBars(replay.snapshot().tracks[1].id).at(-1)!.time) / 1000, utcBase + 900);

  replay.step(4);
  assert.equal(Date.parse(replay.snapshot().simulatedTime) / 1000, utcBase + 1_500);
  assert.equal(Date.parse(replay.visibleBars(replay.snapshot().tracks[1].id).at(-1)!.time) / 1000, utcBase + 1_200);

  replay.seek(utcBase + 1_560);
  assert.equal(Date.parse(replay.snapshot().simulatedTime) / 1000, utcBase + 1_560);
  assert.equal(replay.snapshot().tracks[0].cursorSeq, 25);
  assert.equal(replay.snapshot().tracks[1].cursorSeq, 4);
  replay.step(-1);
  assert.equal(Date.parse(replay.snapshot().simulatedTime) / 1000, utcBase + 1_500);
  replay.setPlaying(true);
  replay.advancePlaybackBar();
  assert.equal(Date.parse(replay.snapshot().simulatedTime) / 1000, utcBase + 1_560);
  replay.restart();
  assert.equal(Date.parse(replay.snapshot().simulatedTime) / 1000, utcBase + 1_260);
  assert.deepEqual(replay.snapshot().tracks.map((track) => track.cursorSeq), [20, 3]);
});

test("mixed 5m clock exposes only fully closed 1m bars and uses each track interval", () => {
  const replay = createReplay({
    sessionId: "local-bars:mixed-5m-clock",
    startTime: utcBase + 1_200,
    speed: 1,
    now: (utcBase + 4_000) * 1000,
    tracks: [
      { slot: 0, symbol: "BINANCE:BTCUSDT", chartTimeframe: "5m", candles: timeframeCandles(300, utcBase, utcBase + 2_100) },
      { slot: 1, symbol: "BINANCE:ETHUSDT", chartTimeframe: "1m", candles: timeframeCandles(60, utcBase, utcBase + 2_100) },
    ],
  });

  assert.equal(Date.parse(replay.snapshot().simulatedTime) / 1000, utcBase + 1_500);
  assert.equal(Date.parse(replay.visibleBars(replay.snapshot().tracks[1].id).at(-1)!.time) / 1000, utcBase + 1_440);
  assert.equal(replay.snapshot().tracks[0].dataset?.baseIntervalSeconds, 300);
  assert.equal(replay.snapshot().tracks[1].dataset?.baseIntervalSeconds, 60);
  assert.equal(Date.parse(replay.snapshot().tracks[0].dataset?.lastAvailableTime ?? "") / 1000, utcBase + 2_400);
  assert.equal(Date.parse(replay.snapshot().tracks[1].dataset?.lastAvailableTime ?? "") / 1000, utcBase + 2_160);

  replay.step(1);
  assert.equal(Date.parse(replay.snapshot().simulatedTime) / 1000, utcBase + 1_800);
  assert.equal(Date.parse(replay.visibleBars(replay.snapshot().tracks[1].id).at(-1)!.time) / 1000, utcBase + 1_740);
});

test("a nonzero clock slot controls replay interval and UTC cutoff", () => {
  const replay = createReplay({
    sessionId: "local-bars:nonzero-clock",
    startTime: utcBase + 1_200,
    speed: 1,
    now: (utcBase + 4_000) * 1000,
    clockSlot: 1,
    tracks: [
      { slot: 0, symbol: "BINANCE:BTCUSDT", chartTimeframe: "1m", candles: timeframeCandles(60, utcBase, utcBase + 2_100) },
      { slot: 1, symbol: "BINANCE:ETHUSDT", chartTimeframe: "5m", candles: timeframeCandles(300, utcBase, utcBase + 2_100) },
    ],
  });

  assert.equal(replay.snapshot().replayIntervalSeconds, 300);
  assert.equal(Date.parse(replay.snapshot().simulatedTime) / 1000, utcBase + 1_500);
  assert.deepEqual(replay.snapshot().tracks.map((track) => track.cursorSeq), [24, 4]);
});

test("mixed replay rejects a selected cutoff without a common future or an incomplete tail", () => {
  const minuteBars = timeframeCandles(60, utcBase, utcBase + 1_200);
  const fiveMinuteBars = timeframeCandles(300, utcBase, utcBase + 1_200);
  assert.throws(() => createReplay({
    sessionId: "local-bars:no-common-future",
    startTime: utcBase + 1_200,
    speed: 1,
    now: (utcBase + 1_260) * 1000,
    clockSlot: 0,
    tracks: [
      { slot: 0, symbol: "BINANCE:BTCUSDT", chartTimeframe: "1m", candles: minuteBars },
      { slot: 1, symbol: "BINANCE:ETHUSDT", chartTimeframe: "5m", candles: fiveMinuteBars },
    ],
  }), /no shared future candle/i);
});

test("mixed replay preserves genuine missing higher-timeframe bars without revealing later bars early", () => {
  const higherTimeframe = timeframeCandles(300, utcBase, utcBase + 900)
    .filter((bar) => bar.time !== utcBase + 300);
  const replay = createReplay({
    sessionId: "local-bars:mixed-missing-bar",
    startTime: utcBase + 600,
    speed: 1,
    now: (utcBase + 3_000) * 1000,
    clockSlot: 0,
    tracks: [
      { slot: 0, symbol: "BINANCE:BTCUSDT", chartTimeframe: "1m", candles: timeframeCandles(60, utcBase, utcBase + 1_500) },
      { slot: 1, symbol: "BINANCE:ETHUSDT", chartTimeframe: "5m", candles: higherTimeframe },
    ],
  });
  const secondaryId = replay.snapshot().tracks[1].id;

  assert.deepEqual(replay.visibleBars(secondaryId).map((bar) => Date.parse(bar.time) / 1000), [utcBase]);
  replay.step(4);
  assert.deepEqual(replay.visibleBars(secondaryId).map((bar) => Date.parse(bar.time) / 1000), [
    utcBase,
    utcBase + 600,
  ]);
});
