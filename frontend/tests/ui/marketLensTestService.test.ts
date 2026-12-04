import assert from "node:assert/strict";
import test from "node:test";
import { isCompatibleMarketLensTestService } from "../../src/testing/marketLensTestService";

const identity = {
  service: "marketlens",
  apiVersion: 1,
  status: "ready",
  projectRoot: "C:/work/MarketLens/frontend",
};

test("test-service identity accepts only the expected app version and project root", () => {
  assert.equal(isCompatibleMarketLensTestService(identity, "C:/work/MarketLens/frontend", "win32"), true);
  assert.equal(isCompatibleMarketLensTestService({ ...identity, projectRoot: "C:/old/MarketLens/frontend" }, "C:/work/MarketLens/frontend", "win32"), false);
  assert.equal(isCompatibleMarketLensTestService({ ...identity, service: "another-app" }, "C:/work/MarketLens/frontend", "win32"), false);
  assert.equal(isCompatibleMarketLensTestService({ ...identity, apiVersion: 2 }, "C:/work/MarketLens/frontend", "win32"), false);
  assert.equal(isCompatibleMarketLensTestService({ ...identity, status: "booting" }, "C:/work/MarketLens/frontend", "win32"), false);
  assert.equal(isCompatibleMarketLensTestService({ ...identity, projectRoot: "c:/WORK/MarketLens/frontend" }, "C:/work/MarketLens/frontend", "win32"), true);
  assert.equal(isCompatibleMarketLensTestService({ ...identity, projectRoot: "/work/MarketLens/frontend" }, "/work/MarketLens/frontend", "linux"), true);
  assert.equal(isCompatibleMarketLensTestService({ ...identity, projectRoot: "/work/old" }, "/work/MarketLens/frontend", "linux"), false);
});
