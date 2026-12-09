import { APP_WINDOW_TITLE, isSessionToken } from "../src/allowlist.js";
import { FixedDevLauncher } from "../src/dev-launcher.js";
import { WindowsUiaProvider } from "../src/windows-uia-provider.js";

try {
  const launcher = new FixedDevLauncher();
  const status = launcher.status();
  if (!status.running || !isSessionToken(status.sessionToken) ||
      !Number.isSafeInteger(status.processId) || !Array.isArray(status.windowProcessIds)) {
    process.stdout.write(JSON.stringify({ found: false, name: APP_WINDOW_TITLE }) + "\n");
    process.exit(0);
  }
  const provider = new WindowsUiaProvider();
  const windows = provider.listMarketXWindows({
    sessionToken: status.sessionToken,
    browserProcessId: status.processId,
    windowProcessIds: status.windowProcessIds,
  });
  if (windows.length > 1) throw new Error("marketx_window_ambiguous");
  const window = windows[0];
  if (window) {
    const clientBounds = window.clientBounds;
    if (!clientBounds || !Number.isSafeInteger(clientBounds.width) || !Number.isSafeInteger(clientBounds.height) ||
        clientBounds.width <= 0 || clientBounds.height <= 0) throw new Error("window_client_bounds_unavailable");
    const image = provider.captureMarketXWindow({
      sessionToken: status.sessionToken, browserProcessId: status.processId,
      windowProcessIds: status.windowProcessIds, windowHandle: window.windowHandle, processId: window.processId,
    });
    if (image.mimeType !== "image/png" || typeof image.data !== "string" || image.data.length === 0) {
      throw new Error("marketx_window_capture_unavailable");
    }
    try {
      provider.pointerAction({
        sessionToken: status.sessionToken, browserProcessId: status.processId,
        windowProcessIds: status.windowProcessIds, windowHandle: window.windowHandle, processId: window.processId,
        action: "move", x: 20000, y: 0,
      });
      throw new Error("pointer_boundary_check_unexpectedly_succeeded");
    } catch (error) {
      if (error?.message !== "pointer_outside_marketx_client_area") throw error;
    }
  }
  process.stdout.write(JSON.stringify(window
    ? { found: true, windowHandle: window.windowHandle, processId: window.processId, name: APP_WINDOW_TITLE, bounds: window.bounds, clientBounds: window.clientBounds, windowCapture: "passed", boundaryCheck: "passed" }
    : { found: false, name: APP_WINDOW_TITLE }) + "\n");
} catch (error) {
  process.stderr.write(String(error?.message ?? "windows_uia_smoke_failed") + "\n");
  process.exitCode = 1;
}
