import assert from "node:assert/strict";
import { test } from "node:test";

import {
  canShowPineSourceControls,
  canShowUserFavoriteControls,
  canUsePrivatePineWorkspace,
  fallbackBottomTabForAuth,
  fallbackRightPanelTabForAuth,
  visibleBottomPanelTabs,
  visibleIndicatorBrowserTabs,
  visibleRightPanelTabs,
} from "../../src/services/privateWorkspaceAccess";
import type { AuthStatus } from "../../src/store/authStore";
import type { BottomTab, RightPanelTab } from "../../src/store/uiStore";

// Replay is not a dock tab any more: TradingView drives it from the top toolbar
// and the in-chart control bar, so the dock only carries workspace surfaces.
// Pine is not a dock tab either: it is a right-sidebar tab.
const bottomTabs: { key: BottomTab; label: string }[] = [
  { key: "journal", label: "Journal" },
  { key: "analytics", label: "Analytics" },
  { key: "logs", label: "Logs" },
];

// Right-sidebar tabs: Pine alone needs the private workspace service.
const rightPanelTabs: { key: RightPanelTab; label: string }[] = [
  { key: "watchlist", label: "Watchlist" },
  { key: "objects", label: "Object tree" },
  { key: "data", label: "API data" },
  { key: "pine", label: "Pine Editor" },
];

test("private Pine workspace is available only after authentication", () => {
  const blocked: AuthStatus[] = ["loading", "anonymous", "authenticating"];

  for (const status of blocked) {
    assert.equal(canUsePrivatePineWorkspace(status), false);
    assert.equal(canShowPineSourceControls(status), false);
    assert.equal(canShowUserFavoriteControls(status), false);
    assert.deepEqual(visibleIndicatorBrowserTabs(status), [
      "technicals",
      "smc",
      "featured",
    ]);
  }

  assert.equal(canUsePrivatePineWorkspace("authed"), true);
  assert.equal(canShowPineSourceControls("authed"), true);
  assert.equal(canShowUserFavoriteControls("authed"), true);
  assert.deepEqual(visibleIndicatorBrowserTabs("authed"), [
    "technicals",
    "smc",
    "featured",
    "favorites",
    "myScripts",
  ]);
});

test("bottom panel hides private workspace tabs for signed-out users", () => {
  assert.deepEqual(
    visibleBottomPanelTabs(bottomTabs, "anonymous").map((tab) => tab.key),
    ["logs"],
  );
  assert.deepEqual(
    visibleBottomPanelTabs(bottomTabs, "authed").map((tab) => tab.key),
    ["journal", "analytics", "logs"],
  );
  // The dock list above carries no Replay and no Pine entry: neither belongs to
  // `BottomTab` any more, so they can never reappear as dock tabs by accident.
});

test("signed-out users are moved away from private bottom panel tabs", () => {
  assert.equal(fallbackBottomTabForAuth("journal", "anonymous"), "logs");
  assert.equal(fallbackBottomTabForAuth("analytics", "anonymous"), "logs");
  assert.equal(fallbackBottomTabForAuth("logs", "anonymous"), "logs");
  assert.equal(fallbackBottomTabForAuth("journal", "loading"), "logs");
  assert.equal(fallbackBottomTabForAuth("journal", "authed"), "journal");
});

test("right sidebar keeps Pine behind the private workspace gate", () => {
  assert.deepEqual(
    visibleRightPanelTabs(rightPanelTabs, "anonymous").map((tab) => tab.key),
    ["watchlist", "objects", "data"],
  );
  assert.deepEqual(
    visibleRightPanelTabs(rightPanelTabs, "authed").map((tab) => tab.key),
    ["watchlist", "objects", "data", "pine"],
  );
});

test("a persisted Pine tab falls back instead of leaving a blank sidebar", () => {
  assert.equal(fallbackRightPanelTabForAuth("pine", "anonymous"), "watchlist");
  assert.equal(fallbackRightPanelTabForAuth("pine", "loading"), "watchlist");
  assert.equal(fallbackRightPanelTabForAuth("pine", "authed"), "pine");
  assert.equal(fallbackRightPanelTabForAuth("objects", "anonymous"), "objects");
  assert.equal(fallbackRightPanelTabForAuth("data", "anonymous"), "data");
});
