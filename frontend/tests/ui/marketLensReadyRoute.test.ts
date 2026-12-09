import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../../src/app/api/test/ready/route";

const mutableEnvironment = process.env as Record<string, string | undefined>;

test("development health route identifies MarketLens and disables caching", async () => {
  const previous = mutableEnvironment.NODE_ENV;
  mutableEnvironment.NODE_ENV = "development";
  try {
    const response = GET();
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
    assert.equal(payload.service, "marketlens");
    assert.equal(payload.apiVersion, 1);
    assert.equal(payload.status, "ready");
    assert.equal(payload.projectRoot, process.cwd());
  } finally {
    if (previous === undefined) delete mutableEnvironment.NODE_ENV;
    else mutableEnvironment.NODE_ENV = previous;
  }
});

test("production health route does not expose the test interface", () => {
  const previous = mutableEnvironment.NODE_ENV;
  mutableEnvironment.NODE_ENV = "production";
  try {
    const response = GET();
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
  } finally {
    if (previous === undefined) delete mutableEnvironment.NODE_ENV;
    else mutableEnvironment.NODE_ENV = previous;
  }
});
