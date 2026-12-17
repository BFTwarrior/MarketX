import { afterEach, expect, test, vi } from "vitest";
import { Mt5Provider } from "./Mt5Provider";

vi.mock("@/services/api/client", () => ({
  isBackendApiConfigured: () => false,
  apiWebSocketUrl: () => { throw new Error("Unexpected offline socket URL"); },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("an unconfigured MT5 subscription reports an error without connecting or retrying", () => {
  vi.useFakeTimers();
  const socket = Object.assign(vi.fn(), { OPEN: 1, CONNECTING: 0 });
  vi.stubGlobal("WebSocket", socket);
  const onEvent = vi.fn();
  const provider = new Mt5Provider({ onEvent });
  provider.subscribe({ symbol: "EURUSD", channels: ["ticker"] });
  expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({
    type: "status",
    provider: "mt5",
    status: "error",
    error: expect.stringMatching(/backend/i),
  }));
  expect(socket).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  provider.disconnect();
});
