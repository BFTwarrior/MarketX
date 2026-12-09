export interface PlaywrightServerPolicy {
  port: number;
  baseURL: string;
  healthURL: string;
  command: string;
  reuseExistingServer: false;
  reuseRequested: boolean;
  timeout: number;
}

export function resolvePlaywrightServerPolicy({
  platform,
  env,
}: {
  platform: string;
  env: Record<string, string | undefined>;
}): PlaywrightServerPolicy {
  const rawPort = env.PLAYWRIGHT_PORT ?? "3107";
  if (!/^\d+$/.test(rawPort)) {
    throw new Error(`PLAYWRIGHT_PORT must be an integer between 1024 and 65535; received ${rawPort}`);
  }
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`PLAYWRIGHT_PORT must be between 1024 and 65535; received ${rawPort}`);
  }

  return {
    port,
    baseURL: `http://127.0.0.1:${port}`,
    healthURL: `http://127.0.0.1:${port}/api/test/ready`,
    command: `node tools/playwright-test-server.mjs --port ${port}`,
    // Playwright's built-in reuse bypasses response-body validation. Reuse is
    // handled by the wrapper after checking the MarketLens identity payload.
    reuseExistingServer: false,
    reuseRequested: env.PLAYWRIGHT_REUSE_SERVER === "1",
    timeout: 120_000,
  };
}
