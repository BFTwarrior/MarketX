import { afterEach, expect, test, vi } from "vitest";
import { ReplayClientStore } from "@/store/replayClientStore";
import type { ReplaySessionSnapshot } from "@/services/api/resources/replayApi";
import { ReplaySocket } from "./replaySocket";

vi.hoisted(() => {
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_DEV_API_PROXY", "false");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("a prepared backend replay cannot replace the local snapshot or retry without a backend", async () => {
  const time = "2026-01-01T00:00:00Z";
  const snapshot: ReplaySessionSnapshot = {
    id: "previous",
    status: "paused",
    mode: "single_chart",
    generation: 1,
    version: 1,
    lastEventSeq: 0,
    speed: 1,
    replayIntervalSeconds: 60,
    startTime: time,
    simulatedTime: time,
    tracks: [],
    createdAt: time,
    updatedAt: time,
  };
  const store = new ReplayClientStore();
  store.replaceSession(snapshot, {});
  const socket = new ReplaySocket("next", store);
  const ws = vi.fn();
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", ws);
  await expect(socket.connect({
    snapshot: { ...snapshot, id: "next" },
    barsByTrack: {},
  })).rejects.toMatchObject({ code: "backend_unconfigured" });
  expect(store.getState().connection).toBe("error");
  expect(store.getState().snapshot?.id).toBe("previous");
  expect(ws).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
