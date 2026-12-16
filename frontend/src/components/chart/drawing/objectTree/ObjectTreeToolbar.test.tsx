import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appLanguageAtom } from "@/store/localeStore";
import { drawingsAtom, symbolAtom } from "@/store/chartStore";
import { drawingCommandManager } from "../history/CommandManager";
import { ObjectTreeToolbar } from "./ObjectTreeToolbar";

afterEach(() => {
  cleanup();
  drawingCommandManager.clear();
  window.localStorage.clear();
});

function setup(count: number) {
  const store = createStore();
  store.set(appLanguageAtom, "zh");
  store.set(symbolAtom, "BINANCE:BTCUSDT.P");
  store.set(drawingsAtom, [{
    id: "test", sync: { mode: "global", symbol: "BINANCE:BTCUSDT.P" }, name: "Trend 1", tool: "trendline", points: [{ price: 4, time: 42 }, { price: 5, time: 43 }],
    color: "#2962ff", lineWidth: 1, updatedAt: Date.UTC(2026, 11, 12),
  }]);
  const clone = vi.fn();
  const group = vi.fn();
  render(<Provider store={store}>
    <ObjectTreeToolbar canGroup={!!count} selectedCount={count} onClone={clone} onGroup={group} />
  </Provider>);
  return { store, clone, group };
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("Object tree toolbar", () => {
  it.each([0, 1, 2])("keeps four buttons with %i drawings selected", count => {
    const { clone, group } = setup(count);
    const controls = screen.getAllByRole("button");
    expect(controls).toHaveLength(4);
    for (const item of controls) expect(item.className).toContain("w-[38px]");
    expect(screen.queryByRole("button", { name: "移动到图表" })).toBeNull();
    expect(screen.queryByRole("button", { name: "复制" })).toBeNull();
    click("创建组");
    click("克隆");
    expect(clone).toHaveBeenCalledTimes(Number(!!count));
    expect(group).toHaveBeenCalledTimes(Number(!!count));
    expect(controls[2].hasAttribute("disabled")).toBe(true);
  });

  it("opens the layout dialog and filters real drawings by scope", () => {
    const { store } = setup(0);
    click("管理布局绘图");
    const dialog = screen.getByRole("dialog");
    expect(screen.getByRole("button", { name: "已在布局内同步" }).getAttribute("aria-pressed")).toBe("true");
    click("未同步");
    expect(screen.getByText("目前还没有未同步的绘图")).toBeTruthy();
    click("全局同步");
    click(/^BINANCE:BTCUSDT.P/);
    expect(screen.getByText(/Trend 1/, { selector: "span" })).toBeTruthy();
    click("删除 Trend 1");
    expect(store.get(drawingsAtom)).toHaveLength(0);
    act(() => { drawingCommandManager.undo(); });
    expect(store.get(drawingsAtom)).toHaveLength(1);
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
