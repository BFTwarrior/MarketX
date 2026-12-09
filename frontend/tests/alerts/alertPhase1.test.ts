import assert from "node:assert/strict";
import { test } from "node:test";

import {
  alertChannelFlags,
  alertChannelsFromFlags,
  expiresAtForExpiryKind,
  isAlertExpired,
  MAX_ALERT_MESSAGE_LENGTH,
} from "../../src/store/alertModel";
import { formatAlertNotificationMessage } from "../../src/services/notifications/alertMessage";
import { getDefaultStore } from "jotai";
import {
  alertsAtom,
  createAlertAtom,
  expireAlertAtom,
  expiredAlertsAtom,
} from "../../src/store/alertStore";

test("legacy boolean flags derive the TradingView channel list", () => {
  assert.deepEqual(
    alertChannelsFromFlags({
      toast: true,
      sound: true,
      email: false,
      emailPlain: false,
      webhook: false,
      browser: false,
      push: true,
      telegram: false,
      discord: false,
    }),
    ["popup", "sound", "push"],
  );
});

test("channel selection maps back to persistent flags", () => {
  const flags = alertChannelFlags([
    "popup",
    "email",
    "emailPlain",
    "webhook",
    "discord",
  ]);
  assert.equal(flags.toast, true);
  assert.equal(flags.email, true);
  assert.equal(flags.emailPlain, true);
  assert.equal(flags.webhook, true);
  assert.equal(flags.sound, false);
  assert.equal(flags.browser, false);
  assert.equal(flags.push, false);
  assert.equal(flags.telegram, false);
  assert.equal(flags.discord, true);
});

test("TradingView expiry presets resolve to the documented durations", () => {
  const now = Date.UTC(2026, 9, 24, 12, 0, 0);
  assert.equal(expiresAtForExpiryKind("never", now), null);
  assert.equal(
    expiresAtForExpiryKind("oneWeek", now),
    Math.floor((now + 7 * 24 * 60 * 60 * 1000) / 1000),
  );
  assert.equal(
    expiresAtForExpiryKind("oneMonth", now),
    Math.floor((now + 30 * 24 * 60 * 60 * 1000) / 1000),
  );
  const endOfDay = expiresAtForExpiryKind("endOfDay", now);
  assert.equal(endOfDay !== null, true);
  assert.equal(new Date((endOfDay as number) * 1000).getHours(), 23);
  assert.equal(new Date((endOfDay as number) * 1000).getMinutes(), 59);
  assert.equal(
    expiresAtForExpiryKind("custom", now, now + 60_000),
    Math.floor((now + 60_000) / 1000),
  );
  assert.equal(expiresAtForExpiryKind("custom", now), null);
});

test("a scheduled expiry one minute out becomes expired afterwards", () => {
  const now = Date.UTC(2026, 9, 24, 12, 0, 0);
  const alert = { expiresAt: (now + 60_000) / 1000 };
  assert.equal(isAlertExpired(alert, now), false);
  assert.equal(isAlertExpired(alert, now + 59_000), false);
  assert.equal(isAlertExpired(alert, now + 60_000), true);
  assert.equal(isAlertExpired({ expiresAt: null }, now + 60_000), false);
});

test("custom message replaces the legacy notification body", () => {
  const rendered = formatAlertNotificationMessage({
    symbol: "BTCUSDT.P",
    condition: "crossUp",
    targetPrice: 81_728.8,
    triggerPrice: 81_730,
    triggeredAt: Date.UTC(2026, 9, 24, 12, 0, 0),
    message: "BTCUSDT.P 穿过 81,728.8",
    source: "test",
  });
  assert.equal(rendered.body, "BTCUSDT.P 穿过 81,728.8");
});

test("an empty custom message keeps the legacy template", () => {
  const rendered = formatAlertNotificationMessage({
    symbol: "EURUSD",
    condition: "above",
    targetPrice: 1.1,
    triggerPrice: 1.11,
    triggeredAt: Date.UTC(2026, 9, 24, 12, 0, 0),
    message: "",
    note: "legacy note",
    source: "test",
  });
  assert.match(rendered.body, /Sự kiện:/);
  assert.match(rendered.body, /Ghi chú: legacy note/);
});

test("message length limit is the documented 500 code points", () => {
  assert.equal(MAX_ALERT_MESSAGE_LENGTH, 500);
  assert.equal([..."x".repeat(600)].slice(0, MAX_ALERT_MESSAGE_LENGTH).length, 500);
  const store = getDefaultStore();
  assert.throws(() =>
    store.set(createAlertAtom, {
      symbol: "EURUSD",
      condition: "above",
      price: 1.1,
      message: "x".repeat(MAX_ALERT_MESSAGE_LENGTH + 1),
    }),
  );
});

test("scheduled expiry moves an active alert into the expired set", () => {
  const store = getDefaultStore();
  const alert = store.set(createAlertAtom, {
    symbol: "EURUSD",
    condition: "above",
    price: 1.1,
    expiryKind: "custom",
    expiresAt: Date.now() / 1000 + 60,
  });
  assert.equal(store.get(alertsAtom).length, 1);
  store.set(expireAlertAtom, alert.id, Date.now(), "schedule");
  assert.equal(store.get(alertsAtom).length, 0);
  assert.equal(store.get(expiredAlertsAtom).length, 1);
  assert.equal(store.get(expiredAlertsAtom)[0]?.id, alert.id);
});
