import { defineConfig } from "@playwright/test";
import process from "node:process";

const port = process.env.PLAYWRIGHT_PORT ?? "3000";
process.env.MARKETLENS_TEST_PROJECT_ROOT = process.cwd();

export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: "line",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    ...(process.platform === "win32" ? { channel: "msedge" as const } : {}),
    headless: true,
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
});
