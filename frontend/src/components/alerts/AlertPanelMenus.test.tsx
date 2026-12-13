import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AlertMoreMenu, LogMoreMenu, SortMenu } from "./AlertPanelMenus";
import { getAlertPanelCopy } from "./alertPanelCopy";

vi.mock("@/components/ui/Dropdown", async () => {
  const React = await import("react");
  return {
    Dropdown: ({ trigger, children }: {
      trigger: (open: boolean) => ReactNode;
      children: (close: () => void) => ReactNode;
    }) => {
      const [open, setOpen] = React.useState(false);
      return (
        <div>
          <div onClick={() => setOpen((value) => !value)}>{trigger(open)}</div>
          {open && children(() => setOpen(false))}
        </div>
      );
    },
  };
});

const copy: Parameters<typeof AlertMoreMenu>[0]["copy"] = (key, variables) =>
  getAlertPanelCopy("zh", key, variables);

afterEach(cleanup);

describe("alert panel menus", () => {
  it("renders unavailable choices as disabled 32px rows without explanations", () => {
    render(
      <AlertMoreMenu
        copy={copy}
        alertCount={0}
        activeCount={0}
        inactiveCount={0}
        statusFilter="all"
        onStatusFilterChange={vi.fn()}
        currentSymbolOnly={false}
        onCurrentSymbolOnlyChange={vi.fn()}
        kindFilter="all"
        onKindFilterChange={vi.fn()}
        display={{ customName: true, message: false, sourceIcon: true, symbolLogo: true, lastTriggered: false }}
        onDisplayChange={vi.fn()}
        onRestartInactive={vi.fn()}
        onPauseAll={vi.fn()}
        onDeleteInactive={vi.fn()}
        onDeleteAllAlerts={vi.fn()}
        onAlertSettings={vi.fn()}
        notifications={<span>Notifications</span>}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: copy("more") }));
    const menu = screen.getByRole("menu", { name: copy("more") });
    for (const key of ["currentTimeframe", "technicalIndicators", "watchlist", "alertQuota"] as const) {
      const item = within(menu).getByText(copy(key)).closest("button")!;
      expect(item).toHaveProperty("disabled", true);
      expect(item.className).toContain("h-[32px]");
      expect(item.className).toContain("text-[14px]");
      expect(item.getAttribute("title")).toBeNull();
      expect(item.textContent).not.toContain(copy("unavailable"));
    }
  });

  it("changes sort from the sort menu", () => {
    const onChange = vi.fn();
    render(<SortMenu copy={copy} sort={{ field: "createdAt", direction: "desc" }} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: copy("sort") }));
    const choices = screen.getAllByRole("menuitemradio");
    expect(choices).toHaveLength(10);
    expect(choices[0].className).toContain("h-[32px]");
    fireEvent.click(choices[0]);
    expect(onChange).toHaveBeenCalledWith({ field: "symbol", direction: "asc" });
  });

  it("runs log export from the log menu", () => {
    const onDownload = vi.fn();
    render(
      <LogMoreMenu
        copy={copy}
        logRows={[{ key: "1", kind: "history", time: 1, symbol: "A", detail: "event" }]}
        currentSymbolOnly={false}
        onCurrentSymbolOnlyChange={vi.fn()}
        kindFilter="all"
        onKindFilterChange={vi.fn()}
        display={{ customName: true, message: false, symbolLogo: true, webhookStatus: true }}
        onDisplayChange={vi.fn()}
        onDownload={onDownload}
        onAlertSettings={vi.fn()}
        notifications={<span>Notifications</span>}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: copy("more") }));
    fireEvent.click(screen.getByRole("menuitem", { name: copy("downloadCsv") }));
    expect(onDownload).toHaveBeenCalledOnce();
  });
});
