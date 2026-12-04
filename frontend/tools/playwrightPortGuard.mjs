import { createConnection } from "node:net";

export function probeLoopbackPort(port, timeoutMs = 500) {
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    return Promise.reject(new Error(`Invalid loopback port: ${String(port)}`));
  }

  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: "127.0.0.1", port });
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      callback(value);
    };
    const timer = setTimeout(() => {
      finish(reject, new Error(`Timed out checking loopback port ${port} after ${timeoutMs}ms`));
    }, timeoutMs);

    socket.once("connect", () => finish(resolve, true));
    socket.once("error", (error) => {
      if (error.code === "ECONNREFUSED") finish(resolve, false);
      else finish(reject, new Error(`Could not verify loopback port ${port}: ${error.code || error.message}`));
    });
  });
}

export function resolvePlaywrightServerAction({
  portOccupied,
  reuseRequested,
  existingServiceCompatible,
}) {
  if (!portOccupied) return "start";
  if (reuseRequested && existingServiceCompatible) return "reuse";
  if (reuseRequested) {
    throw new Error("The occupied Playwright port is not a verified MarketLens test service; refusing to reuse it.");
  }
  throw new Error("The Playwright port is already occupied. Choose a free PLAYWRIGHT_PORT or explicitly enable verified reuse.");
}
