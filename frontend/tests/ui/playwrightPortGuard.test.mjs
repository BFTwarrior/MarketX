import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:net";
import {
  probeLoopbackPort,
  resolvePlaywrightServerAction,
} from "../../tools/playwrightPortGuard.mjs";

test("loopback port probe distinguishes occupied from available ports", async () => {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    assert.equal(await probeLoopbackPort(address.port), true);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
  assert.equal(await probeLoopbackPort(address.port), false);
});

test("an occupied port is reused only with explicit opt-in and verified identity", () => {
  assert.equal(resolvePlaywrightServerAction({
    portOccupied: false,
    reuseRequested: false,
    existingServiceCompatible: false,
  }), "start");
  assert.equal(resolvePlaywrightServerAction({
    portOccupied: true,
    reuseRequested: true,
    existingServiceCompatible: true,
  }), "reuse");
  assert.throws(() => resolvePlaywrightServerAction({
    portOccupied: true,
    reuseRequested: false,
    existingServiceCompatible: true,
  }), /already occupied/);
  assert.throws(() => resolvePlaywrightServerAction({
    portOccupied: true,
    reuseRequested: true,
    existingServiceCompatible: false,
  }), /not a verified MarketLens/);
});
