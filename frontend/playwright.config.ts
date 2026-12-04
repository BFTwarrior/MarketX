import { defineConfig } from "@playwright/test";
import { resolvePlaywrightServerPolicy } from "./src/testing/playwrightServerPolicy";

const policy = resolvePlaywrightServerPolicy({
  platform: process.platform,
  env: process.env,
});
const onWindows = process.platform === "win32";
const frontendRoot = __dirname;
process.env.MARKETLENS_TEST_PROJECT_ROOT = frontendRoot;

export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: "line",
  use: {
    baseURL: policy.baseURL,
    ...(onWindows ? { channel: "msedge" as const } : {}),
    headless: true,
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: policy.command,
    cwd: frontendRoot,
    url: policy.healthURL,
    reuseExistingServer: policy.reuseExistingServer,
    timeout: policy.timeout,
  },
});
