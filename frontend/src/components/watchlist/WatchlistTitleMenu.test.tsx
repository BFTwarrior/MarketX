import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { WatchlistList } from "@/store/watchlistStore";
import { WATCHLIST_COPY } from "./watchlistDetailsCopy";
import { WatchlistTitleMenu } from "./WatchlistTitleMenu";

vi.mock("@/components/ui/Dropdown", () => ({
  Dropdown: ({ trigger, children }: {
    trigger: (open: boolean) => ReactNode;
    children: (close: () => void) => ReactNode;
  }) => (
    <div>
      {trigger(true)}
      {children(() => undefined)}
    </div>
  ),
}));

const lists: WatchlistList[] = [
  {
    id: "local-main",
    name: "Main",
    symbols: ["AAPL"],
    sections: [],
    shared: false,
    sortKey: "manual",
    sortDir: "asc",
  },
];

function renderMenu(actions = { onCopy: () => undefined, onCreate: () => undefined }) {
  return render(
    <WatchlistTitleMenu
      activeId="local-main"
      lists={lists}
      language="en"
      name="Main"
      symbolCount={1}
      sectionCount={0}
      readOnly={false}
      shared={false}
      onSelectList={() => undefined}
      onRemoveList={() => undefined}
      onRename={() => undefined}
      onAddSection={() => undefined}
      onClear={() => undefined}
      onCopy={actions.onCopy}
      onCreate={actions.onCreate}
    />,
  );
}

afterEach(cleanup);

it("opens the saved-list picker from the Open list action", () => {
  renderMenu();

  fireEvent.click(screen.getByText(WATCHLIST_COPY.en.openList));
  expect(screen.getByRole("button", { name: WATCHLIST_COPY.en.back })).not.toBeNull();
});

it("opens the saved-list picker with Shift+W", () => {
  renderMenu();

  fireEvent.keyDown(window, { key: "w", shiftKey: true });
  expect(screen.getByRole("button", { name: WATCHLIST_COPY.en.back })).not.toBeNull();
});

it("leaves the list picker closed while an editable field has focus", () => {
  renderMenu();
  const input = document.createElement("input");
  document.body.append(input);

  fireEvent.keyDown(input, { key: "w", shiftKey: true });
  expect(screen.queryByRole("button", { name: WATCHLIST_COPY.en.back })).toBeNull();

  input.remove();
});

it("leaves list alerts unavailable when no batch-alert action is supplied", () => {
  renderMenu();

  expect(
    screen.getByRole("button", {
      name: new RegExp(WATCHLIST_COPY.en.alertList),
    }),
  ).toHaveProperty("disabled", true);
});


it("shows unsupported actions disabled without unavailable labels or tooltips", () => {
  renderMenu();
  for (const label of [WATCHLIST_COPY.en.shareList, WATCHLIST_COPY.en.alertList, WATCHLIST_COPY.en.uploadList]) {
    const button = screen.getByRole("button", { name: label });
    expect(button).toHaveProperty("disabled", true);
    expect(button.hasAttribute("title")).toBe(false);
  }
  expect(screen.queryByText("Unavailable")).toBeNull();
});


it("keeps copy and create actions connected", () => {
  const actions = { onCopy: vi.fn(), onCreate: vi.fn() };
  renderMenu(actions);
  fireEvent.click(screen.getByRole("button", { name: WATCHLIST_COPY.en.makeCopy }));
  fireEvent.click(screen.getByRole("button", { name: /Create new list/ }));
  expect(actions.onCopy).toHaveBeenCalledOnce();
  expect(actions.onCreate).toHaveBeenCalledOnce();
});

it("keeps disabled menu labels clipped without adding unavailable text or tooltips", () => {
  renderMenu();
  const button = screen.getByRole("button", { name: WATCHLIST_COPY.en.shareList });
  const label = screen.getByText(WATCHLIST_COPY.en.shareList);
  expect(button.className).toContain("disabled:text-ink-faint");
  expect(label.className).toContain("min-w-0");
  expect(label.className).toContain("truncate");
  expect(button.hasAttribute("title")).toBe(false);
});


it("keeps built-in deletion disabled and allows ordinary-list deletion without selecting it", () => {
  const onRemoveList = vi.fn();
  const onSelectList = vi.fn();
  const builtIn = { ...lists[0], id: "built-in", name: "Built in", builtIn: true as const };
  render(
    <WatchlistTitleMenu
      activeId="built-in" lists={[builtIn, lists[0]]} language="en" name="Built in"
      symbolCount={1} sectionCount={0} readOnly shared={false}
      onSelectList={onSelectList} onRemoveList={onRemoveList} onRename={() => undefined}
      onAddSection={() => undefined} onClear={() => undefined} onCopy={() => undefined}
      onCreate={() => undefined}
    />,
  );
  fireEvent.click(screen.getByText(WATCHLIST_COPY.en.openList));
  const disabled = screen.getByRole("button", { name: "Remove Built in" });
  expect(disabled).toHaveProperty("disabled", true);
  expect(disabled.className).toContain("text-ink-faint");
  fireEvent.click(disabled);
  expect(onRemoveList).not.toHaveBeenCalled();
  const remove = screen.getByRole("button", { name: "Remove Main" });
  expect(remove.className).toContain("focus-visible:opacity-100");
  fireEvent.click(remove);
  expect(onRemoveList).toHaveBeenCalledWith("local-main");
  expect(onSelectList).not.toHaveBeenCalled();
});

it("uses a localized default and prompt for every supported list language", () => {
  const expected = {
    en: "Untitled list", zh: "未命名列表", "zh-TW": "未命名清單",
    ja: "無題のリスト", vi: "Danh sách chưa đặt tên", ko: "제목 없는 목록",
  };
  for (const lang of Object.keys(expected) as Array<keyof typeof expected>) {
    const copy = WATCHLIST_COPY[lang];
    expect(copy.untitledList).toBe(expected[lang]);
    expect(copy.createListTitle.trim()).not.toBe("");
    expect(copy.listName.trim()).not.toBe("");
  }
});

it("localizes watchlist row labels and keeps symbol and section placeholders", () => {
  for (const [language, copy] of Object.entries(WATCHLIST_COPY)) {
    for (const key of ["expandSection", "collapseSection", "renameSection", "renameHint",
      "deleteSection", "deleteNamedSection", "removeTicker"] as const) {
      expect(copy[key]?.trim()).toBeTruthy();
      if (language !== "en") expect(copy[key]).not.toBe(WATCHLIST_COPY.en[key]);
    }
    for (const key of ["renameSection", "deleteNamedSection", "removeTicker"] as const) {
      expect(copy[key]).toContain("{name}");
    }
  }
});
