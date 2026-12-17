// @vitest-environment jsdom
import type { ComponentProps, ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AlertPanelContent } from "./AlertPanelContent";
import type { Alert } from "@/store/alertStore";
import { getAlertPanelCopy } from "./alertPanelCopy";
import type { AlertPanelLogRow } from "./alertPanelModel";

vi.mock("@/components/ui/Dropdown", async () => {
  const React = await import("react");
  return {
    Dropdown: ({
      trigger,
      children,
    }: {
      trigger: (open: boolean) => ReactNode;
      children: (close: () => void) => ReactNode;
    }) => {
      const [open, setOpen] = React.useState(false);
      return (
        <div>
          <div onClick={() => setOpen((value) => !value)}>{trigger(open)}</div>
          {open && <div>{children(() => setOpen(false))}</div>}
        </div>
      );
    },
  };
});


const sampleAlert: Alert = {
  id: "alert-1",
  symbol: "BINANCE:BTCUSDT",
  condition: "above",
  price: 90,
  status: "active",
  enabled: true,
  locked: false,
  createdAt: 1_700_000_000,
  updatedAt: 1_700_000_000,
  armingRevision: 1,
  recurring: false,
  expiryKind: "never",
  expiresAt: null,
  message: "At close",
  messageCustom: true,
  channels: [],
  notificationSchedule: { mode: "24/7" },
  toast: false,
  sound: false,
  email: false,
  emailPlain: false,
  webhook: false,
  browser: false,
  push: false,
  telegram: false,
  discord: false,
};

const baseLogRow: AlertPanelLogRow = {
  key: "btc-log",
  kind: "history",
  time: 1_700_000_000_000,
  symbol: "BINANCE:BTCUSDT",
  detail: "Above 90 @ 91",
  name: "BTC breakout",
  message: "Notify at close",
  webhookEnabled: true,
};

function makeProps(
  overrides: Partial<ComponentProps<typeof AlertPanelContent>> = {},
): ComponentProps<typeof AlertPanelContent> {
  const props: ComponentProps<typeof AlertPanelContent> = {
    copy: (key, variables) => getAlertPanelCopy("zh", key, variables),
    tab: "alerts",
    setTab: vi.fn(),
    alerts: [],
    filteredAlerts: [],
    logRows: [],
    alertCount: 2,
    activeCount: 1,
    inactiveCount: 1,
    currentSymbol: "BINANCE:BTCUSDT",
    statusFilter: "all",
    setStatusFilter: vi.fn(),
    currentSymbolOnly: false,
    setCurrentSymbolOnly: vi.fn(),
    kindFilter: "all",
    setKindFilter: vi.fn(),
    logCurrentSymbolOnly: false,
    setLogCurrentSymbolOnly: vi.fn(),
    logKindFilter: "all",
    setLogKindFilter: vi.fn(),
    display: {
      customName: true,
      message: false,
      sourceIcon: true,
      symbolLogo: true,
      lastTriggered: false,
    },
    setDisplay: vi.fn(),
    logDisplay: {
      customName: true,
      message: false,
      symbolLogo: true,
      webhookStatus: true,
    },
    setLogDisplay: vi.fn(),
    sort: { field: "createdAt", direction: "desc" },
    setSort: vi.fn(),
    searchOpen: false,
    setSearchOpen: vi.fn(),
    query: "",
    setQuery: vi.fn(),
    replayActive: false,
    notificationSettings: <div>Notification controls</div>,
    onCreate: vi.fn(),
    onClearLog: vi.fn(),
    onRestartInactive: vi.fn(),
    onPauseAll: vi.fn(),
    onDeleteInactive: vi.fn(),
    onDeleteAllAlerts: vi.fn(),
    onAlertSettings: vi.fn(),
    onDownloadLog: vi.fn(),
    onEdit: vi.fn(),
    onSelectSymbol: vi.fn(),
    onDelete: vi.fn(),
    onToggleAlert: vi.fn(),
    onRearm: vi.fn(),
    conditionText: () => "Price above 90",
    expiryText: () => "No expiry",
    timeText: () => "2023/11/14 22:13",
    lastTriggeredTime: () => undefined,
  };
  return Object.assign(props, overrides);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("alert panel controls", () => {
  it("keeps the empty-state create action legible and respects replay mode", () => {
    const props = makeProps({ alertCount: 0 });
    const view = render(<AlertPanelContent {...props} />);
    const create = screen.getByTestId("alert-new");
    const icon = create.parentElement!.querySelector("svg")!;
    expect(icon.getAttribute("viewBox")).toBe("0 0 116 116");
    expect(icon.querySelector("path")?.getAttribute("d")).toContain("A37 37");
    fireEvent.click(create);
    view.rerender(<AlertPanelContent {...props} replayActive />);
    fireEvent.click(screen.getByTestId("alert-new"));
    fireEvent.click(screen.getByTestId("alert-new-header"));
    expect(props.onCreate).toHaveBeenCalledTimes(1);
  });

  it("offers ten direction choices across the five sort fields", () => {
    const props = makeProps();
    render(<AlertPanelContent {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "排序" }));

    expect(screen.getAllByRole("menuitemradio")).toHaveLength(10);
    fireEvent.click(screen.getAllByRole("menuitemradio")[1]);
    expect(props.setSort).toHaveBeenCalledWith({ field: "symbol", direction: "desc" });
  });

  it("dispatches status, display, and inactive batch actions from the alerts menu", () => {
    const props = makeProps();
    render(<AlertPanelContent {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "更多" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "不活动（1）" }));
    expect(props.setStatusFilter).toHaveBeenCalledWith("inactive");

    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "消息" }));
    expect(props.setDisplay).toHaveBeenCalledWith("message");

    fireEvent.click(screen.getByRole("menuitem", { name: "重启所有不活动警报" }));
    expect(props.onRestartInactive).toHaveBeenCalledTimes(1);
  });
});

describe("alert log filters and CSV export", () => {
  it("disables clear on an empty log and exports only rows visible under the symbol filter", () => {
    const empty = makeProps({ tab: "log", logRows: [] });
    const emptyView = render(<AlertPanelContent {...empty} />);
    expect(screen.getByRole("button", { name: "清除日志" })).toHaveProperty("disabled", true);
    const description = screen.getByText(empty.copy("logEmpty"));
    const illustration = description.previousElementSibling;
    expect(illustration?.getAttribute("width")).toBe("120");
    expect(illustration?.getAttribute("aria-hidden")).toBe("true");
    emptyView.unmount();

    const onDownloadLog = vi.fn();
    const onClearLog = vi.fn();
    const rows = [
      baseLogRow,
      { ...baseLogRow, key: "eth-log", symbol: "BINANCE:ETHUSDT" },
    ];
    const props = makeProps({
      tab: "log",
      logRows: rows,
      logCurrentSymbolOnly: true,
      onDownloadLog,
      onClearLog,
    });
    render(<AlertPanelContent {...props} />);

    const clearButton = screen.getByRole("button", { name: "清除日志" });
    expect(clearButton).toHaveProperty("disabled", false);
    fireEvent.click(clearButton);
    expect(onClearLog).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "更多" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "下载日志为 CSV" }));

    expect(onDownloadLog).toHaveBeenCalledWith([baseLogRow]);
  });
  it("exports only price rows for the selected symbol, excluding unknown and drawing events", () => {
    const price = { ...baseLogRow, key: "price", isPrice: true };
    const onDownloadLog = vi.fn();
    const props = makeProps({
      tab: "log",
      logRows: [
        price,
        { ...price, key: "other", symbol: "BINANCE:ETHUSDT" },
        { ...price, key: "drawing", isPrice: false },
        baseLogRow,
      ],
      logCurrentSymbolOnly: true,
      logKindFilter: "price",
      onDownloadLog,
    });
    render(<AlertPanelContent {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "更多" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "下载日志为 CSV" }));
    expect(onDownloadLog).toHaveBeenCalledWith([price]);
  });
});

describe("alert row actions and unsupported filters", () => {
  it("keeps every bulk alert action disabled when the alert list is empty", () => {
    render(
      <AlertPanelContent
        {...makeProps({
          alertCount: 0,
          activeCount: 0,
          inactiveCount: 0,
          statusFilter: "all",
        })}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "更多" }));

    for (const label of [
      "重启所有不活动警报",
      "全部暂停",
      "删除所有不活动警报",
      "删除所有警报",
    ]) {
      expect(screen.getByRole("menuitem", { name: label })).toHaveProperty(
        "disabled",
        true,
      );
    }
  });

  it("routes symbol selection, edit, toggle, and delete from a real alert row", () => {
    const props = makeProps({
      alerts: [sampleAlert],
      filteredAlerts: [sampleAlert],
    });
    render(<AlertPanelContent {...props} />);

    fireEvent.click(
      screen.getByRole("button", {
        name: "在图表中显示商品 BINANCE:BTCUSDT",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "编辑警报" }));
    fireEvent.click(screen.getByRole("switch", { name: "停用警报" }));
    fireEvent.click(screen.getByRole("button", { name: "删除警报" }));

    expect(props.onSelectSymbol).toHaveBeenCalledWith(sampleAlert);
    expect(props.onEdit).toHaveBeenCalledWith(sampleAlert);
    expect(props.onToggleAlert).toHaveBeenCalledWith(sampleAlert);
    expect(props.onDelete).toHaveBeenCalledWith(sampleAlert);
  });

  it("disables timeframe and unsupported alert-source filters without stored data", () => {
    render(<AlertPanelContent {...makeProps()} />);

    fireEvent.click(screen.getByRole("button", { name: "更多" }));

    expect(
      screen.getByRole("menuitemcheckbox", { name: /当前周期/ }),
    ).toHaveProperty("disabled", true);
    expect(
      screen.getByRole("menuitemradio", { name: /技术指标/ }),
    ).toHaveProperty("disabled", true);
    expect(
      screen.getByRole("menuitemradio", { name: /自选表/ }),
    ).toHaveProperty("disabled", true);
  });

});
