import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ApiError,
  describeUserFacingError,
} from "../../src/services/api/errors";

test("backend API errors include useful status context", () => {
  const described = describeUserFacingError(
    new ApiError(500, "internal_server_error", "database unavailable"),
    "Workspace sync failed",
  );

  assert.equal(described.title, "Workspace sync failed");
  assert.match(described.message, /Backend error \(500\)/);
  assert.match(described.message, /database unavailable/);
  assert.match(described.technical ?? "", /500 internal_server_error/);
});

test("backend 401 errors are shown as expired guest workspace sessions", () => {
  const described = describeUserFacingError(
    new ApiError(401, "unauthorized", "unauthorized"),
    "Publish script failed",
  );

  assert.match(described.message, /guest workspace session expired/i);
  assert.match(described.message, /Retry/i);
});

test("network failures explain backend connectivity", () => {
  const described = describeUserFacingError(
    new TypeError("Failed to fetch"),
    "Workspace API unavailable",
  );

  assert.match(described.message, /Cannot connect to the backend API/);
  assert.match(described.message, /service connection and the configured API address/);
  assert.doesNotMatch(described.message, /Go backend|NEXT_PUBLIC_API_BASE_URL/);
  assert.equal(described.technical, "Failed to fetch");
});

test("timeouts keep the underlying error without assuming an execution gateway", () => {
  const timeout = new Error("Request timed out");
  timeout.name = "TimeoutError";
  const described = describeUserFacingError(timeout, "History load failed");

  assert.match(described.message, /did not respond in time/);
  assert.doesNotMatch(described.message, /Go API|Rust execution gateway/);
  assert.equal(described.technical, timeout.message);
});

