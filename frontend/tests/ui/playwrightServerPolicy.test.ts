import assert from "node:assert/strict";
import test from "node:test";
import { resolvePlaywrightServerPolicy } from "../../src/testing/playwrightServerPolicy";

test("browser tests use a dedicated loopback port and identity health URL", () => {
  const policy = resolvePlaywrightServerPolicy({
    platform: "win32",
    env: {},
  });

  assert.equal(policy.port, 3107);
  assert.equal(policy.baseURL, "http://127.0.0.1:3107");
  assert.equal(policy.healthURL, "http://127.0.0.1:3107/api/test/ready");
  assert.match(policy.command, /playwright-test-server\.mjs/);
  assert.equal(policy.reuseExistingServer, false);
  assert.equal(policy.reuseRequested, false);
});

test("server reuse is opt-in and port override is validated", () => {
  const policy = resolvePlaywrightServerPolicy({
    platform: "linux",
    env: {
      PLAYWRIGHT_PORT: "3111",
      PLAYWRIGHT_REUSE_SERVER: "1",
    },
  });

  assert.equal(policy.port, 3111);
  assert.match(policy.command, /playwright-test-server\.mjs/);
  assert.equal(policy.reuseExistingServer, false);
  assert.equal(policy.reuseRequested, true);
  assert.throws(
    () => resolvePlaywrightServerPolicy({
      platform: "linux",
      env: { PLAYWRIGHT_PORT: "oops" },
    }),
    /PLAYWRIGHT_PORT/,
  );
  assert.throws(
    () => resolvePlaywrightServerPolicy({
      platform: "linux",
      env: { PLAYWRIGHT_PORT: "300" },
    }),
    /1024.*65535/,
  );
});

test("only explicit numeric opt-in enables server reuse", () => {
  for (const value of ["", "true", "yes", "0"]) {
    const policy = resolvePlaywrightServerPolicy({
      platform: "linux",
      env: { PLAYWRIGHT_REUSE_SERVER: value },
    });
    assert.equal(policy.reuseExistingServer, false);
    assert.equal(policy.reuseRequested, false);
  }
});

