import { describe, expect, it } from "vitest";
import {
  ALERT_PANEL_SORT_FIELDS,
  DEFAULT_ALERT_PANEL_SORT,
  filterAlertPanelRows,
  isPriceAlertHistoryEntry,
  latestAlertTriggerTimes,
  selectAlertLogEntries,
  serializeAlertLogCsv,
  sortAlertPanelRows,
  type AlertPanelLogRow,
  type AlertPanelRecord,
} from "./alertPanelModel";
import {
  ALERT_PANEL_COPY,
  ALERT_PANEL_LANGUAGES,
  getAlertPanelCopy,
  type AlertPanelCopyKey,
} from "./alertPanelCopy";
import type { Alert, AlertHistoryEntry } from "@/store/alertStore";
import { alertLogSnapshotKey } from "@/store/alertModel";

function record(
  overrides: Partial<AlertPanelRecord> & Pick<AlertPanelRecord, "id" | "symbol">,
): AlertPanelRecord {
  const { id, symbol, ...fields } = overrides;
  return {
    condition: "above",
    price: 100,
    enabled: true,
    status: "active",
    createdAt: 100,
    updatedAt: 100,
    note: "",
    message: "",
    webhook: false,
    ...fields,
    id,
    symbol,
  };
}

const btc = record({
  id: "btc",
  symbol: "BINANCE:BTCUSDT",
  note: "Zulu",
  message: "BTC crossed",
  condition: "above",
  price: 90,
  createdAt: 300,
  enabled: true,
});
const eth = record({
  id: "eth",
  symbol: "BINANCE:ETHUSDT",
  note: "Alpha",
  message: "ETH crossed",
  condition: "below",
  price: 20,
  createdAt: 100,
  enabled: false,
});

describe("alert panel model", () => {
  it("defaults to creation time descending", () => {
    expect(DEFAULT_ALERT_PANEL_SORT).toEqual({
      field: "createdAt",
      direction: "desc",
    });
    expect(sortAlertPanelRows([eth, btc], DEFAULT_ALERT_PANEL_SORT, [])).toEqual([
      btc,
      eth,
    ]);
  });

  it("exposes the five measured sort fields in both directions", () => {
    expect(ALERT_PANEL_SORT_FIELDS).toEqual([
      "symbol",
      "name",
      "info",
      "createdAt",
      "triggerTime",
    ]);
    for (const field of ALERT_PANEL_SORT_FIELDS) {
      for (const direction of ["asc", "desc"] as const) {
        expect(
          sortAlertPanelRows(
            [btc, eth],
            { field, direction },
            [
              { alertId: btc.id, triggerTime: 800 },
              { alertId: eth.id, triggerTime: 900 },
            ],
          ),
        ).toHaveLength(2);
      }
    }
    expect(
      sortAlertPanelRows([btc, eth], { field: "symbol", direction: "asc" }, []),
    ).toEqual([btc, eth]);
    expect(
      sortAlertPanelRows([btc, eth], { field: "name", direction: "asc" }, []),
    ).toEqual([eth, btc]);
    expect(
      sortAlertPanelRows([btc, eth], { field: "triggerTime", direction: "desc" }, [
        { alertId: btc.id, triggerTime: 800 },
        { alertId: eth.id, triggerTime: 900 },
      ]),
    ).toEqual([eth, btc]);
  });

  it("sorts by the latest trigger across the alert and its history", () => {
    const newerAlert = record({ id: "newer", symbol: "A", triggeredAt: 900 });
    const olderAlert = record({ id: "older", symbol: "B", triggeredAt: 800 });

    expect(
      sortAlertPanelRows([olderAlert, newerAlert], { field: "triggerTime", direction: "desc" }, [
        { alertId: "newer", triggerTime: 700 },
        { alertId: "older", triggerTime: 800 },
      ]),
    ).toEqual([newerAlert, olderAlert]);
  });

  it("uses the latest saved or historical trigger for active alert display", () => {
    const recurring = record({ id: "recurring", symbol: "A", triggeredAt: 900 });
    const historical = record({ id: "historical", symbol: "B", triggeredAt: 700 });
    const untriggered = record({ id: "new", symbol: "C" });
    const times = latestAlertTriggerTimes([recurring, historical, untriggered], [
      { alertId: "recurring", triggerTime: 800 },
      { alertId: "historical", triggerTime: 1_700_000_000_000 },
    ]);

    expect(times.get("recurring")).toBe(900_000);
    expect(times.get("historical")).toBe(1_700_000_000_000);
    expect(times.has("new")).toBe(false);
  });
});

describe("alert matching and filtering", () => {
  it("filters active, inactive, current-symbol, and matching text records", () => {
    expect(
      filterAlertPanelRows([btc, eth], {
        status: "active",
        currentSymbol: null,
        query: "",
      }),
    ).toEqual([btc]);
    expect(
      filterAlertPanelRows([btc, eth], {
        status: "inactive",
        currentSymbol: "BINANCE:ETHUSDT",
        query: "eth crossed",
      }),
    ).toEqual([eth]);
    expect(
      filterAlertPanelRows([btc, eth], {
        status: "all",
        currentSymbol: "BINANCE:BTCUSDT",
        query: "alpha",
      }),
    ).toEqual([]);
  });

  it("filters mixed target types with the current symbol", () => {
    const fixed = record({ id: "fixed", symbol: btc.symbol, technicalTarget: { version: 1, kind: "fixed-price", price: 90 } });
    const line = record({ id: "line", symbol: btc.symbol, technicalTarget: {
      version: 1, kind: "dynamic-line", a: { time: 1, price: 90 }, b: { time: 2, price: 91 },
      domain: "ray", interpolation: "linear",
    } });
    const options = { status: "all" as const, currentSymbol: btc.symbol, query: "" };
    expect(filterAlertPanelRows([btc, fixed, line, eth], { ...options, kind: "all" })).toEqual([btc, fixed, line]);
    expect(filterAlertPanelRows([btc, fixed, line, eth], { ...options, kind: "price" })).toEqual([btc, fixed]);
  });

  it("uses matching snapshots and does not infer history type from evidence", () => {
    const event = { id: "event", alertId: "a", triggerTime: 100, evidence: { current: { price: 99, timestamp: 100 } } } as AlertHistoryEntry;
    const line = { id: "a", triggeredAt: 100, technicalTarget: {
      version: 1, kind: "dynamic-line", a: { time: 1, price: 90 }, b: { time: 2, price: 91 },
      domain: "ray", interpolation: "linear",
    } } as Alert;
    const fixed = { id: "a", technicalTarget: { version: 1, kind: "fixed-price", price: 90 } } as Alert;
    expect(isPriceAlertHistoryEntry(event, [fixed], [line])).toBe(false);
    expect(isPriceAlertHistoryEntry(event, [fixed], [])).toBe(true);
    expect(isPriceAlertHistoryEntry(event, [{ id: "a" } as Alert], [])).toBe(true);
    expect(isPriceAlertHistoryEntry(event, [], [])).toBe(false);
  });

  it("matches the translated condition text supplied by the active locale", () => {
    expect(
      filterAlertPanelRows([btc, eth], {
        status: "all",
        currentSymbol: null,
        query: "向上穿越",
        describe: (alert) =>
          alert.symbol === btc.symbol ? "向上穿越 90" : "向下穿越 20",
      }),
    ).toEqual([btc]);
  });
});

describe("alert event history, CSV and localization", () => {
  it("shows one event for a one-time trigger and hides cleared snapshots", () => {
    const triggered = { id: "one", triggeredAt: 1_700_000_000, updatedAt: 1_700_000_000 } as Alert;
    const expired = { id: "expired", expiredAt: 1_700_000_100, updatedAt: 1_700_000_100 } as Alert;
    const event = { id: "event", alertId: "one", triggerTime: 1_700_000_000_000 } as AlertHistoryEntry;
    const earlier = { id: "earlier", alertId: "one", triggerTime: 1_699_999_999 } as AlertHistoryEntry;

    const visible = selectAlertLogEntries([triggered], [expired], [event, earlier], []);
    expect(visible.triggered).toEqual([triggered]);
    expect(visible.history).toEqual([earlier]);
    expect(visible.expired).toEqual([expired]);

    const cleared = selectAlertLogEntries([triggered], [expired], [event, earlier], [
      alertLogSnapshotKey("triggered", triggered),
      alertLogSnapshotKey("expired", expired),
      JSON.stringify(["history", event.id]),
      JSON.stringify(["history", earlier.id]),
    ]);
    expect(cleared).toEqual({ triggered: [], expired: [], history: [] });
  });

  it("serializes log rows as escaped CSV with the real available fields", () => {
    const row: AlertPanelLogRow = {
      key: "h-1",
      kind: "history",
      time: 1_700_000_000_000,
      symbol: "BINANCE:BTCUSDT",
      detail: 'crossed, then said "done"\nconfirmed',
      name: "Breakout",
      message: "At close",
      webhookEnabled: false,
    };

    expect(
      serializeAlertLogCsv([row], {
        time: "Time",
        symbol: "Symbol",
        event: "Event",
        details: "Details",
        name: "Name",
        message: "Message",
        webhook: "Webhook setting",
        history: "History",
        triggered: "Triggered",
        expired: "Expired",
        enabled: "Enabled",
        disabled: "Disabled",
        unavailable: "Unavailable",
      }),
    ).toBe(
      'Time,Symbol,Event,Details,Name,Message,Webhook setting\r\n' +
        '2023-11-14T22:13:20.000Z,BINANCE:BTCUSDT,History,' +
        '"crossed, then said ""done""\nconfirmed",Breakout,At close,Disabled',
    );
  });

  it("provides complete panel copy in each shipped language", () => {
    const keys = Object.keys(ALERT_PANEL_COPY.en) as AlertPanelCopyKey[];

    expect(ALERT_PANEL_LANGUAGES).toEqual(["en", "zh", "zh-TW", "ja", "vi", "ko"]);
    for (const language of ALERT_PANEL_LANGUAGES) {
      for (const key of keys) {
        expect(ALERT_PANEL_COPY[language][key].trim()).not.toBe("");
      }
    }
    expect(getAlertPanelCopy("zh", "alertsEmpty")).toBe(
      "当满足您的条件时，警报会立即通知您。创建警报以开始。",
    );
    expect(getAlertPanelCopy("zh", "logEmpty")).toBe(
      "尚未触发任何警报！如果已触发，您将在此处看到列表。",
    );
  });
});

it("exports formula-like content as text even after spaces and control characters", () => {
  const csv = serializeAlertLogCsv([{
    key: "guard", kind: "history", time: 0, symbol: "@symbol", detail: "  +detail",
    name: "-name", message: '\t=SUM(1,2)',
  }], {
    time: "Time", symbol: "Symbol", event: "Event", details: "Detail",
    name: "Name", message: "Message", webhook: "Webhook", history: "History",
    triggered: "Triggered", expired: "Expired", enabled: "On", disabled: "Off", unavailable: "",
  });
  expect(csv.split("\r\n")[1]).toBe(",'@symbol,History,'  +detail,'-name,\"'\t=SUM(1,2)\",");
});
