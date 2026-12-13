import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WATCHLIST_COPY } from "./watchlistDetailsCopy";
import { WatchlistSettingsMenu } from "./WatchlistSettingsMenu";

vi.mock("@/components/ui/Dropdown", () => ({
  Dropdown: ({ trigger, children, width, panelStyle }: {
    trigger: (open: boolean) => React.ReactNode;
    children: (close: () => void) => React.ReactNode;
    width: number;
    panelStyle: React.CSSProperties;
  }) => (
    <div>
      {trigger(true)}
      <div data-testid="settings-panel" style={{ width, ...panelStyle }}>{children(() => undefined)}</div>
    </div>
  ),
}));

afterEach(cleanup);

it("changes the selected grouping and data columns from settings", () => {
  const onGroupByChange = vi.fn();
  const onColumnToggle = vi.fn();

  render(
    <WatchlistSettingsMenu
      language="en"
      tableView
      groupBy="custom"
      columns={["last", "change", "changePct"]}
      display={{ logo: true, symbol: true, name: false }}
      onTableViewChange={() => undefined}
      onGroupByChange={onGroupByChange}
      onColumnToggle={onColumnToggle}
      onDisplayToggle={() => undefined}
    />,
  );

  fireEvent.click(screen.getByRole("radio", { name: WATCHLIST_COPY.en.groupCurrency }));
  fireEvent.click(screen.getByRole("checkbox", { name: WATCHLIST_COPY.en.columnVolume }));

  expect(onGroupByChange).toHaveBeenCalledWith("currency");
  expect(onColumnToggle).toHaveBeenCalledWith("volume");
});

it("keeps options without a supported data source disabled", () => {
  render(
    <WatchlistSettingsMenu
      language="en"
      tableView
      groupBy="custom"
      columns={["last", "change", "changePct"]}
      display={{ logo: true, symbol: true, name: false }}
      onTableViewChange={() => undefined}
      onGroupByChange={() => undefined}
      onColumnToggle={() => undefined}
      onDisplayToggle={() => undefined}
    />,
  );

  expect(
    screen.getByRole("radio", { name: /^Sector/ }),
  ).toHaveProperty("disabled", true);
  expect(
    screen.getByRole("checkbox", { name: /^Extended hours/ }),
  ).toHaveProperty("disabled", true);
});


it("uses an automatically sized panel and exposes symbol and name as exclusive choices", () => {
  const onDisplayToggle = vi.fn();
  const onTableViewChange = vi.fn();
  render(
    <WatchlistSettingsMenu
      language="en" tableView groupBy="custom" columns={["last"]}
      display={{ logo: true, symbol: true, name: false }}
      onTableViewChange={onTableViewChange} onGroupByChange={() => undefined}
      onColumnToggle={() => undefined} onDisplayToggle={onDisplayToggle}
    />,
  );

  expect(screen.getByTestId("settings-panel").style.width).toBe("222px");
  expect(screen.getByTestId("settings-panel").style.height).toBe("");
  expect(screen.queryByText(WATCHLIST_COPY.en.sortBy)).toBeNull();
  expect(screen.getByRole("radio", { name: WATCHLIST_COPY.en.displaySymbol }).getAttribute("aria-checked")).toBe("true");
  expect(screen.getByRole("radio", { name: WATCHLIST_COPY.en.displayName }).getAttribute("aria-checked")).toBe("false");
  fireEvent.click(screen.getByRole("radio", { name: WATCHLIST_COPY.en.displayName }));
  fireEvent.click(screen.getByRole("switch", { name: WATCHLIST_COPY.en.tableView }));
  expect(onDisplayToggle).toHaveBeenCalledWith("name");
  expect(onTableViewChange).toHaveBeenCalledWith(false);
  expect(screen.queryByText("Unavailable")).toBeNull();
  expect(screen.getByRole("radio", { name: WATCHLIST_COPY.en.groupSector }).hasAttribute("title")).toBe(false);
});

it("keeps selected, unchecked and disabled controls distinct in both themes", () => {
  const onGroupByChange = vi.fn();
  const onColumnToggle = vi.fn();
  render(
    <WatchlistSettingsMenu
      language="en"
      tableView
      groupBy="sector"
      columns={["last", "extendedHours"]}
      display={{ logo: true, symbol: false, name: true }}
      onTableViewChange={() => undefined}
      onGroupByChange={onGroupByChange}
      onColumnToggle={onColumnToggle}
      onDisplayToggle={() => undefined}
    />,
  );

  const sector = screen.getByRole("radio", { name: WATCHLIST_COPY.en.groupSector });
  expect(sector).toHaveProperty("disabled", true);
  expect(sector.getAttribute("aria-checked")).toBe("true");
  expect(sector.className).toContain("disabled:text-ink-faint");
  expect(sector.className).toContain("dark:bg-[#464646]");

  const disabledColumn = screen.getByRole("checkbox", { name: WATCHLIST_COPY.en.columnExtendedHours });
  expect(disabledColumn).toHaveProperty("disabled", true);
  expect(disabledColumn.getAttribute("aria-checked")).toBe("true");
  expect(disabledColumn.firstElementChild?.className).toContain("bg-[#d1d1d1]");
  expect(disabledColumn.firstElementChild?.className).toContain("dark:bg-[#555555]");
  expect(disabledColumn.firstElementChild?.className).toContain("dark:text-[#a3a3a3]");

  const checked = screen.getByRole("checkbox", { name: WATCHLIST_COPY.en.columnLast });
  const unchecked = screen.getByRole("checkbox", { name: WATCHLIST_COPY.en.columnVolume });
  expect(checked.firstElementChild?.className).toContain("bg-[#222222]");
  expect(checked.firstElementChild?.className).toContain("dark:bg-[#464646]");
  expect(unchecked.firstElementChild?.className).toContain("border-current");
  expect(unchecked.firstElementChild?.className).not.toContain("bg-[#222222]");

  fireEvent.click(sector);
  fireEvent.click(disabledColumn);
  expect(onGroupByChange).not.toHaveBeenCalled();
  expect(onColumnToggle).not.toHaveBeenCalled();
});

it("keeps labels on one clipped line without shrinking controls", () => {
  render(
    <WatchlistSettingsMenu
      language="vi"
      tableView
      groupBy="custom"
      columns={["last"]}
      display={{ logo: true, symbol: true, name: false }}
      onTableViewChange={() => undefined}
      onGroupByChange={() => undefined}
      onColumnToggle={() => undefined}
      onDisplayToggle={() => undefined}
    />,
  );

  for (const [role, name] of [
    ["switch", WATCHLIST_COPY.vi.tableView],
    ["radio", WATCHLIST_COPY.vi.groupCurrency],
    ["checkbox", WATCHLIST_COPY.vi.columnExtendedHours],
    ["radio", WATCHLIST_COPY.vi.displayName],
  ] as const) {
    const control = screen.getByRole(role, { name });
    const label = screen.getByText(name, { selector: "span" });
    expect(label.className).toContain("min-w-0");
    expect(label.className).toContain("truncate");
    expect(control.className).toContain("min-h-8");
  }
  expect(screen.getByRole("switch", { name: WATCHLIST_COPY.vi.tableView }).children[1].className).toContain("shrink-0");
  expect(screen.queryByText("Không khả dụng")).toBeNull();
});
